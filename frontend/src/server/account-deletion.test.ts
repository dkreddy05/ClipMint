import { prepareAccountDeletion } from "./account-deletion";
import { getPrismaClient } from "@/server/prisma";
import { fetchBackend } from "@/server/backend-api";

vi.mock("@/server/prisma", () => ({
  getPrismaClient: vi.fn(),
}));

vi.mock("@/server/backend-api", () => ({
  fetchBackend: vi.fn(),
}));

function mockPrisma(
  ownedTeams: Record<string, unknown>[] = [],
) {
  const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
  const executeRaw = vi.fn().mockResolvedValue(0);
  vi.mocked(getPrismaClient).mockReturnValue({
    team: { findMany: vi.fn().mockResolvedValue(ownedTeams) },
    $executeRaw: executeRaw,
    source: { deleteMany },
  } as never);
  return { deleteMany, executeRaw };
}

describe("prepareAccountDeletion", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchBackend).mockResolvedValue(new Response(null, { status: 200 }));
  });

  it("blocks deleting an account that still owns a team with other members", async () => {
    const { deleteMany } = mockPrisma([
      { id: "team-1", name: "Clip Crew", _count: { members: 2 } },
    ]);

    await expect(prepareAccountDeletion("user-1")).rejects.toMatchObject({
      message: expect.stringContaining("Clip Crew"),
    });
    expect(deleteMany).not.toHaveBeenCalled();
    expect(fetchBackend).not.toHaveBeenCalled();
  });

  it("deletes only sources not shared with another user's task", async () => {
    const { deleteMany } = mockPrisma();

    await prepareAccountDeletion("user-1");

    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        tasks: {
          some: { user_id: "user-1" },
          none: { user_id: { not: "user-1" } },
        },
      },
    });
  });

  it("leaves work done in someone else's team with that team", async () => {
    const { executeRaw } = mockPrisma();

    await expect(prepareAccountDeletion("user-1")).resolves.toBeUndefined();

    const statements = executeRaw.mock.calls.map(([strings]) => (strings as string[]).join("?"));
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("UPDATE tasks SET user_id = teams.owner_id");
    expect(statements[1]).toContain("UPDATE social_posts SET user_id = teams.owner_id");
  });

  it("revokes the connections of a team that goes with its only member", async () => {
    mockPrisma([
      { id: "team-solo-1", name: "Solo Studio", _count: { members: 1 } },
    ]);

    await expect(prepareAccountDeletion("user-1")).resolves.toBeUndefined();
    expect(fetchBackend).toHaveBeenCalledWith("/social/connections", {
      method: "DELETE",
      userId: "user-1",
      teamId: "team-solo-1",
    });
  });

  it("revokes connected social accounts before the account is deleted", async () => {
    const { deleteMany } = mockPrisma();

    await expect(prepareAccountDeletion("user-1")).resolves.toBeUndefined();
    expect(fetchBackend).toHaveBeenCalledWith("/social/connections", {
      method: "DELETE",
      userId: "user-1",
      teamId: null,
    });
    expect(deleteMany).toHaveBeenCalled();
  });

  it("still deletes the account when social revocation fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deleteMany } = mockPrisma();
    vi.mocked(fetchBackend).mockRejectedValueOnce(new Error("backend down"));
    await expect(prepareAccountDeletion("user-1")).resolves.toBeUndefined();

    vi.mocked(fetchBackend).mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(prepareAccountDeletion("user-1")).resolves.toBeUndefined();
    expect(deleteMany).toHaveBeenCalledTimes(2);
  });
});

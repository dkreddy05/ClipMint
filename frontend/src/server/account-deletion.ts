import { APIError } from "better-auth/api";
import { fetchBackend } from "@/server/backend-api";
import { getPrismaClient } from "@/server/prisma";

/**
 * Runs before Better Auth deletes a user (`user.deleteUser.beforeDelete`).
 *
 * Removes the user's video sources: `sources` has no user column, so the
 * `users -> tasks` cascade would leave them orphaned. Tasks, generated clips,
 * sessions, accounts, API keys and social accounts cascade from `users`;
 * feedback submissions are kept, anonymized. Work done inside someone else's
 * team stays with that team.
 */
export async function prepareAccountDeletion(userId: string): Promise<void> {
  const prisma = getPrismaClient();

  // Prevent deleting an account that still owns a team with other members.
  const ownedTeams = await prisma.team.findMany({
    where: { owner_id: userId },
    select: {
      id: true,
      name: true,
      _count: { select: { members: true } },
    },
  });
  for (const team of ownedTeams) {
    if (team._count.members > 1) {
      throw new APIError("BAD_REQUEST", {
        message: `You own team "${team.name}" which still has other members. Transfer ownership or remove them before deleting your account.`,
      });
    }
  }

  // What this person made in a team they don't own belongs to that team. Hand
  // it to the team's owner, or it would cascade away with the user and take
  // the team's clips and scheduled posts with it.
  await prisma.$executeRaw`
    UPDATE tasks SET user_id = teams.owner_id FROM teams
    WHERE tasks.team_id = teams.id AND tasks.user_id = ${userId} AND teams.owner_id <> ${userId}`;
  await prisma.$executeRaw`
    UPDATE social_posts SET user_id = teams.owner_id FROM teams
    WHERE social_posts.team_id = teams.id AND social_posts.user_id = ${userId} AND teams.owner_id <> ${userId}`;

  // Social account rows cascade away with the user; revoke their grants at the
  // platforms first, while the backend can still decrypt the tokens. The
  // personal workspace is named explicitly: the active workspace may be a team,
  // whose connections must survive this person leaving. Teams this person owns
  // alone go with the account, so theirs are revoked too.
  await revokeSocialConnections(userId, null);
  for (const team of ownedTeams) {
    await revokeSocialConnections(userId, team.id);
  }

  // Only sources no other user's task points at.
  await prisma.source.deleteMany({
    where: {
      tasks: {
        some: { user_id: userId },
        none: { user_id: { not: userId } },
      },
    },
  });
}

async function revokeSocialConnections(userId: string, teamId: string | null): Promise<void> {
  try {
    const response = await fetchBackend("/social/connections", { method: "DELETE", userId, teamId });
    if (!response.ok) {
      console.error(`Failed to revoke social connections (HTTP ${response.status})`);
    }
  } catch (error) {
    console.error("Failed to revoke social connections", error);
  }
}

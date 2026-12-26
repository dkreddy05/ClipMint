import { expect, it } from "vitest";

import { mcpSnippets } from "./mcp-setup";

it("keeps the key out of the URL in every snippet", () => {
  const url = "https://mcp.clipmint.com/mcp";
  const snippets = mcpSnippets(url, "sk_test");
  expect(snippets.claudeCode).toBe(
    'claude mcp add --transport http clipmint https://mcp.clipmint.com/mcp --header "Authorization: Bearer sk_test"',
  );
  expect(JSON.parse(snippets.json).mcpServers.clipmint).toEqual({
    url,
    headers: { Authorization: "Bearer sk_test" },
  });
  const desktop = JSON.parse(snippets.claudeDesktop).mcpServers.clipmint;
  expect(desktop.args).toContain(url);
  expect(desktop.env.CLIPMINT_AUTH).toBe("Bearer sk_test");
  expect(snippets.stdio).toContain("CLIPMINT_API_KEY=sk_test");
});

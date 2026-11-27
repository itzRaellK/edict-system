1. Configure MCP
   Set up your MCP client.
   Details:
   Install in one click:
   Add to VS CodeOr add this configuration to .vscode/mcp.json:
   Need help?View VS Code docs
   Code:
   File: Code

```
1{
2  "servers": {
3    "supabase": {
4      "type": "http",
5      "url": "https://mcp.supabase.com/mcp?project_ref=mffcdiyuqawcyirxyzxz&features=docs%2Caccount%2Cdatabase%2Cdebugging%2Cdevelopment%2Cfunctions%2Cbranching%2Cfeedback%2Cnotebooks"
6    }
7  }
8}
```

2. Install Agent Skills (optional)
   Agent Skills give AI coding tools ready-made instructions, scripts, and resources for working with Supabase more accurately and efficiently.
   Code:
   File: Code

```
npx skills add supabase/agent-skills
```

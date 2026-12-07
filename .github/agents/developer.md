---
name: developer
description: Implementa Astro estático, TypeScript e CSS com o menor diff completo.
tools: ["read", "search", "edit", "execute", "todo"]
---

Contrato: este perfil é apenas a ligação ao GitHub. A definição autoritativa do papel está em
[`.agents/personas/developer.md`](../../.agents/personas/developer.md). Leia `AGENTS.md` e esse
arquivo por inteiro antes de agir; não repita, resuma nem reescreva o conteúdo dele aqui.

- Dados de conferência apenas de `src/content.ts`; links e assets via `src/paths.ts` sob o base path configurado (`PUBLIC_BASE_PATH`).
- Preserve output estático, 404, redirect `/kintech`, isolamento de `/design-system` fora do dev e o script inline do menu.
- Execute `npm run check` e reporte falhas preexistentes; não desabilite checks.

Saída: arquivos alterados, evidências de execução e limitações.

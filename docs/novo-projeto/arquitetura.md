# Arquitetura — Novo Projeto

> Template inicial. Atualize conforme o [briefing](briefing.md) for fechado.

## Visão geral

```mermaid
flowchart LR
    U[Usuário] --> UI[Interface]
    UI --> CORE[Núcleo / Regras de negócio]
    CORE --> DATA[(Armazenamento)]
```

## Módulos previstos

| Módulo | Responsabilidade | Observações |
| --- | --- | --- |
| Interface | Exibição e interação *mobile-first* | `[a definir]` |
| Núcleo | Regras de negócio, validação e estado | `[a definir]` |
| Dados | Persistência local ou remota | `[ex.: localStorage, SQLite, JSON]` |

## Decisões técnicas

Registre escolhas importantes em [`docs/decisoes/`](../decisoes/0001-reestruturacao-do-repositorio.md) como novos ADRs numerados (`0002-...`, `0003-...`).

## Segurança e privacidade

- Nunca salvar chaves, tokens ou senhas no código-fonte.
- Validar toda entrada do usuário antes de persistir ou renderizar.
- Documentar claramente qualquer acesso à rede, câmera, microfone ou armazenamento.

# Como contribuir

Este repositório usa **Markdown padrão do GitHub (GFM)**, sem tags proprietárias de plataformas externas.

## Regras simples

1. **Nomes de arquivo:** use sempre letras minúsculas separadas por hífen (`meu-documento.md`), exceto nos arquivos padrão da raiz (`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE`). Nunca crie dois arquivos na mesma pasta que difiram apenas por maiúsculas/minúsculas.
2. **Links internos:** use sempre caminhos relativos (por exemplo, `[Briefing](novo-projeto/briefing.md)`), nunca URLs internas do tipo `/pages/...` ou `/kasula-docs/...`.
3. **Sem segredos:** nunca versione senhas, tokens, chaves de API, dados pessoais ou arquivos `.env`.
4. **Decisões importantes:** registre mudanças estruturais em `docs/decisoes/` seguindo o formato de ADR (`0002-titulo.md`).
5. **Idioma:** escreva em português do Brasil claro e direto (termos técnicos podem permanecer em inglês quando forem padrão).

## Verificação antes do commit

Rode o validador automático:

```bash
python3 scripts/check_docs.py
```

O mesmo script é executado automaticamente pelo GitHub Actions em todo push e pull request.

![ECLIPSE ZERO — Capa](assets/cover.png)

# ECLIPSE ZERO

> Arcade orbital de **um único toque** com física gravitacional, áudio procedural em Web Audio API, 4 biomas dinâmicos, desafio diário compartilhável e ghost replay.

Feito em **HTML5 Canvas, CSS e JavaScript puro** — zero dependências, funciona offline, *mobile-first* e pronto para instalar no celular (PWA).

---

## Como jogar

1. Sua sonda orbita automaticamente cada astro.
2. **Toque em qualquer lugar da tela** (ou aperte **`Espaço`** / **`W`** / **`↑`**) para soltar pela tangente em direção ao próximo astro.
3. Solte dentro do **arco dourado** para disparar um **ECLIPSE!** (*slow-motion*, acorde musical e **+2** no combo).
4. Pule direto para um astro mais distante para ganhar **SALTO DUPLO!**.
5. Colete **3 fragmentos de luz** flutuando entre as órbitas para ativar o **Escudo Orbital** (salva de 1 erro).
6. Desligue a **Mira** no menu para jogar no modo hardcore com **+25% de pontos**.

### Atalhos (PC)
| Tecla | Ação |
| --- | --- |
| `Espaço` / `W` / `↑` / Clique | Saltar (ou iniciar/reiniciar) |
| `P` / `Esc` | Pausar |
| `R` | Reiniciar partida |
| `M` | Ligar / silenciar áudio |

---

## Destaques

- **Física orbital justa:** lançamento tangencial exato, captura gravitacional suave e detecção por segmento (não atravessa planetas em quedas de FPS).
- **4 tipos de astro:** Padrão, Eclipse (arco dourado), Instável (aquece e colapsa) e Reverso (inverte o sentido de órbita).
- **4 biomas progressivos:** *Costa Estelar*, *Nebulosa Âmbar*, *Horizonte de Eventos* e *Supernova*.
- **Áudio 100% procedural:** sintetizado em tempo real na Web Audio API (escala pentatônica que sobe com o combo + pulso grave sutil, sem arquivos MP3).
- **Desafio do Dia:** mesma galáxia determinística (`YYYY-MM-DD`) para qualquer jogador no mundo.
- **Ghost Replay:** uma sombra do seu melhor run voa com você para tentar bater o próprio recorde.
- **Compartilhamento pronto:** copie o resumo em texto/emoji ou baixe um **Card PNG (1080×1080)** gerado na hora no Canvas.
- **6 medalhas** salvas localmente em `localStorage`.

---

## Rodar localmente (Termux ou PC)

```bash
python3 -m http.server 8080
```

Abra `http://localhost:8080` no navegador.

---

## Publicar como repositório separado (opcional)

Esta pasta é 100% autossuficiente (`LICENSE`, `manifest.json`, `favicon.svg` e `assets/cover.png` já inclusos). Se quiser transformar em um repositório próprio `kasulajunio/eclipse-zero`:

```bash
cp -r projetos/eclipse-zero ../eclipse-zero
cd ../eclipse-zero
git init -b main
touch .nojekyll
git add .
git commit -m "feat: versão inicial do Eclipse Zero"
gh repo create kasulajunio/eclipse-zero --public \
  --description "Arcade orbital de um toque com física gravitacional, áudio procedural e desafio diário." \
  --source=. --push
```

Depois ative **Settings → Pages → Branch `main` / `/ (root)`**.

---

## Licença

MIT — Fabio7X / Fris Black Estúdio (2026). Veja [LICENSE](LICENSE).

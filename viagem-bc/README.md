# BC 2026/27 · app da viagem (PWA)

App instalável (Android e iPhone) que funciona offline depois do primeiro acesso. Não tem backend.

- `data.json`: **todos os dados** (preços, horários, restaurantes, dias, roteiro do Beto Carrero, place_id). Edite e publique de novo.
- `app.js`, `styles.css`, `index.html`: o app.
- `sw.js`: modo offline. Se mudar o código (não só o data.json), troque `VERSAO` no topo do arquivo.
- Coordenadas com `"coordConferida": false` são aproximadas: confira no Google Maps e corrija `lat`/`lng`.
- Para testar uma data: `index.html?hoje=2027-01-04T14:00`.

## Publicar de graça
**Netlify Drop (mais fácil):** abra app.netlify.com/drop e arraste esta pasta inteira. Pronto: você recebe um link https.

**GitHub Pages:** crie um repositório, envie estes arquivos, vá em Settings › Pages › Deploy from branch › `main` / root.

**Vercel:** vercel.com › Add New › Project › importe o repositório (sem build, Framework “Other”).

## Instalar no celular
- **Android (Chrome):** abra o link › menu ⋮ › “Instalar app” (ou “Adicionar à tela inicial”).
- **iPhone (Safari):** abra o link › botão Compartilhar › “Adicionar à Tela de Início”.
Abra o app uma vez com internet e passeie pelo mapa da região: os pedaços de mapa vistos ficam guardados para uso offline.

# Eternal Strike 2027 + Meshy

Jogo (HTML único em `public/index.html`) com um servidor local que faz a ponte
segura com a **API do Meshy** para gerar modelos 3D (`.glb`) por texto ou imagem.

## Como rodar

1. Pegue sua chave em https://www.meshy.ai/settings/api
2. Copie `.env.example` para `.env` e cole a chave:
   ```
   MESHY_API_KEY=msy_...
   ```
3. Rode (precisa de Node 18+):
   ```bash
   npm start
   ```
4. Abra:
   - Jogo: http://localhost:3000/
   - Gerador 3D: http://localhost:3000/meshy-studio.html

Modelos salvos pelo Studio ficam em `assets/models/` e são servidos em `/assets/models/nome.glb`.

## Segurança
- A chave fica só no servidor (`.env`, ignorado pelo git). O navegador nunca a vê.
- O servidor só repassa `text-to-3d` e `image-to-3d` e só baixa arquivos de `*.meshy.ai`.
- Limite de 30 requisições/min por IP para proteger seus créditos.

## Estrutura
```
public/index.html         jogo
public/meshy-studio.html  gerador de modelos (texto/imagem → 3D)
server.js                 servidor + proxy do Meshy
assets/models/            .glb gerados
```

## App Android — Não Seguidores

`android/nao-seguidores.apk` é um instalador do `public/nao-seguidores.html` (WebView com seletor de arquivos nativo).
Para gerar de novo: `android/build.sh` (precisa de `aapt apksigner zipalign libandroid-23-java dalvik-exchange default-jdk-headless`).

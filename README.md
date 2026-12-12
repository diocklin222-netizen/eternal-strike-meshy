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

## O terrorista 3D (Meshy)

O time vermelho (**Bandidos / terroristas**) usa o personagem gerado pelo Meshy
(`assets/models/terrorista.glb`: lenço, colete tático, braçadeira vermelha, tatuagem).
Vale para os bots, para o jogador quando joga de Bandido (modo bomba), para o lobby e para o Battle Royale.

**Como funciona** (`public/meshy-terrorista.js`): o jogo já anima todas as ações — andar, correr, sprint,
**dash, deslizar (slide), agachar**, pular, wallrun, mantle, aterrissar, mirar, recuo e morte — num esqueleto de
15 ossos. O plugin lê o GLB rigado, mapeia os ossos do Meshy (`Hips`, `UpLeg`, `ForeArm`…) para esse esqueleto
(mesclando os pesos de skinning), ajusta as proporções (pés no chão, mãos na arma) e a malha passa a seguir
exatamente as mesmas animações. A AK é a arma do próprio jogo, em malha separada (por isso o modelo é **sem arma**).

- Se o GLB não existir ou der erro, o jogo usa os bandidos antigos (nada quebra).
- Desligar: `?mz=0` na URL. Testar outro arquivo: `?mzurl=/assets/models/outro.glb`.
- Console do navegador: `ES_MZ.info` mostra escala, altura, nº de vértices/triângulos.

### Gerar outro personagem (ou refazer este)

Precisa do [Meshy CLI](https://www.npmjs.com/package/meshy-cli) (`npm i -g meshy-cli`, depois `meshy auth login`).
Pipeline usado (≈ 29 créditos no total):

```bash
# 1) imagem de referência → A-pose, sem arma, fundo branco (a arma é do jogo)
meshy image-to-image create --ai-model nano-banana-pro --reference-image-urls ref.png --aspect-ratio 3:4 \
  --prompt "Same character, relaxed A-pose, arms down, hands empty, no weapon, plain white background, full body" --async
# 2) imagem → 3D texturizado, low-poly (~12 mil triângulos), A-pose
meshy image-to-3d create --input-task-id <ID_DA_IMAGEM> --model-type smart-topology --target-polycount 12000 \
  --should-texture true --enable-pbr false --texture-resolution 2k --pose-mode a-pose --target-formats glb --async
# 3) rigging automático (esqueleto + pesos de skinning)
meshy rigging create --input-task-id <ID_DO_3D> --height-meters 1.8 --async
# 4) baixar o GLB rigado (result.rigged_character_glb_url) e reduzir a textura
python3 tools/optimize_glb.py rigged.glb assets/models/terrorista.glb
```

Requisitos do GLB: humanoide **rigado**, em A-pose, com ossos de nome padrão (Mixamo/Meshy). Os clipes de
animação do Meshy não são usados — quem anima é o motor do jogo.

## Segurança
- A chave fica só no servidor (`.env`, ignorado pelo git). O navegador nunca a vê.
- O servidor só repassa `text-to-3d` e `image-to-3d` e só baixa arquivos de `*.meshy.ai`.
- Limite de 30 requisições/min por IP para proteger seus créditos.
- Arquivos estáticos: `/assets/` só serve a pasta `assets/` (corrigido: antes `/assets/..%2f.env` expunha o `.env`).

## Estrutura
```
public/index.html            jogo
public/meshy-terrorista.js   veste o GLB do Meshy no esqueleto do jogo (terrorista 3D)
public/meshy-studio.html     gerador de modelos (texto/imagem → 3D)
server.js                    servidor + proxy do Meshy
assets/models/               .glb (terrorista.glb e os gerados pelo Studio)
tools/optimize_glb.py        reduz a textura de um GLB do Meshy
```

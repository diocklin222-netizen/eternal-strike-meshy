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

## O policial 3D (Meshy)

O time azul (**Polícia**) usa o policial tático gerado pelo Meshy (`assets/models/policia.glb`: capacete com óculos,
balaclava — sem rosto aparente —, colete "POLICE", cinto utilitário, joelheiras). Vale para os bots, para o jogador
quando joga de Polícia (modo bomba), para o lobby e para o Battle Royale. Funciona **exatamente** como o terrorista
abaixo (mesmo plugin, mesmas animações: agachar, deslizar, dash, 8 direções, wallrun, mantle, pular, mirar, morte).
Desligar: `?mp=0` na URL. Testar outro arquivo: `?mpurl=/assets/models/outro.glb`. Se o GLB faltar, voltam os 5
policiais de código. Console: `ES_MP.info`. Refazer: mesma pipeline do terrorista (imagem → 3D smart-topology
12 mil triângulos → rigging → `tools/optimize_glb.py`).

## O terrorista 3D (Meshy)

O time vermelho (**Bandidos / terroristas**) usa o personagem gerado pelo Meshy
(`assets/models/terrorista.glb`: lenço, colete tático, braçadeira vermelha, tatuagem).
Vale para os bots, para o jogador quando joga de Bandido (modo bomba), para o lobby e para o Battle Royale.

**Como funciona** (`public/meshy-personagens.js`, serve aos dois personagens): o jogo já anima todas as ações — andar, correr, sprint,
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

## Texturas realistas do mapa (Meshy)
Todos os mapas usam uma biblioteca de **33 materiais fotográficos** gerados no Meshy (`text-to-image`, nano-banana-pro,
9 créditos cada, ~300 no total) em `assets/textures/` — veja `assets/textures/_atlas_preview.jpg`.
Cada material tem o albedo (`nome.jpg`, 1024 px, repete sem emenda) e o mapa normal (`nome_n.jpg`, 512 px, relevo).

| Mapa | O que mudou |
|---|---|
| **Desarme da bomba** (cidade de arenito, combina com o terrorista) | reboco ocre/creme com rachaduras e descascados, janelas em arco com treliça, arenito no chão, areia, caixotes de madeira, toldos de linho, tapetes persas |
| **Favela** (times / todos contra todos / ranqueado) | tijolo e concreto reais, reboco colorido envelhecido (com remendos de tijolo), portas de aço/madeira, janelas, laje, portão de chapa ondulada |
| **Battle Royale** (Divisa e Costa Azul) | asfalto, calçada, grama, terra, reboco, concreto, telhas, containers, madeira, rocha e areia em cima dos pintores do jogo (faixas, rachaduras e marcas continuam) |

Como funciona: `public/meshy-texturas.js` carrega as fotos **sob demanda** (só o que o modo escolhido usa) e oferece
`ES_TEX.paint(...)` aos pintores de textura (canvas) do jogo. Se a imagem ainda não chegou, o jogo desenha o visual antigo e
repinta sozinho quando ela chega. Os mapas normais entram nos materiais com luz (qualidade média/alta).
No celular as texturas são reduzidas a 512 px. `?tx=0` na URL desliga tudo.

### Gerar/refazer uma textura
```bash
meshy text-to-image create --ai-model nano-banana-pro --aspect-ratio 1:1 --prompt "Seamless tileable PBR albedo texture, flat top-down view of <material>. Even soft diffuse lighting, no shadows, no objects, photorealistic material scan" --async
# baixe o PNG em <pasta>/nome.png e rode (recorta por período, costura a borda, calcula o mapa normal):
python3 tools/make_tileable.py <pasta> assets/textures --quality 82
```

## Novos prédios do Battle Royale (clássico e Ranqueado)
O mapa **Costa Azul** (o mesmo do Battle Royale clássico e do **Battle Royale Ranqueado**) ganhou **18 construções novas**
além das 9 que já existiam (27 modelos no total), com **11 texturas novas do Meshy** (`brick_dark`, `white_brick`,
`facade_panel`, `clinic_floor`, `marble_floor`, `parquet`, `terracotta_floor`, `log_wall`, `rust_roof`, `epoxy_floor`,
`gravel_yard`). O código está no módulo "BR2X" de `public/index.html`.

| Tipo | Modelos |
|---|---|
| Casas (3) | casa de laje, cabana de toras, casa de fazenda |
| Prédios (4) | edifício residencial (3 andares), prédio comercial (4 andares), hotel (3 andares), escola (2 andares) |
| Comércio e serviços (6) | clínica, banco (pórtico com colunas e cofre), delegacia (celas), supermercado, restaurante (mesas na calçada), padaria |
| Indústria e outros (5) | fábrica têxtil (telhado dente-de-serra + chaminé), galpão logístico (racks, paletes, contêineres), oficina mecânica, subestação (transformadores), igreja (torre de sino) |

- Os prédios têm **escada de verdade** (lances alternando entre duas caixas de escada) até o telhado, com guarda-corpo; os bots
  continuam só no térreo (a grade de navegação ignora o que passa de 3 m). Todas as portas internas têm ≥ 2 m.
- Cada prédio tem estacionamento/pátio (carros, contêineres, pneus), placa e baús no térreo, como as casas.
- Os modelos grandes são sorteados por região (norte = indústria, leste/oeste = prédios e serviços, litoral = hotel/restaurante/banco),
  com limite por modelo e garantia de que todos aparecem no mapa. Garagens (4–5) e as lojas continuam onde estavam.
- As fotos dos materiais novos são repintadas sozinhas quando chegam (`ES_TEX.hooks`), então nada fica sem textura se a
  imagem demorar. Nenhum mapa foi gerado como malha 3D do Meshy: tudo é procedural (baixo custo de triângulos).

## Piercing Shot (snipers)
As snipers (**AWP, Barrett M82A1, CheyTac M200**) têm tiro perfurante: o disparo atravessa o inimigo atingido e continua,
podendo acertar **até 3 jogadores** numa só linha. Funciona em todos os modos (inclui Ranqueado CS e Battle Royale / BR Ranqueado).

| Posição | Dano |
|---|---|
| 1º inimigo | 100% |
| 2º inimigo | 75% |
| 3º inimigo | 50% |

- **Só com alinhamento real**: a perfuração usa o mesmo raio e as mesmas hitboxes do tiro (cabeça/corpo/braços/pernas). Quem não está na linha não é atingido.
- **Paredes e obstáculos bloqueiam**: nada atrás de uma parede/construção é atingido. Aliados não levam dano nem gastam vaga de perfuração.
- **Sem perfuração infinita**: o 4º alvo da linha nunca é atingido. Cada jogador sofre no máximo 1 acerto por disparo.
- Multiplicadores existentes (headshot, colete/capacete, queda por distância, bônus do jogador) continuam valendo. O dano das outras armas não muda.
- **Headshot**: o abate garantido por headshot (sem capacete) vale só para o **1º** alvo; no 2º e 3º vale o dano já reduzido — por isso eliminar os três exige pouca vida e boa mira.
- **Feedback**: faíscas/feixe de cores diferentes por alvo, brilho no 2º e 3º, tremor de câmera, som próprio e aviso **DOUBLE PIERCING** / **TRIPLE PIERCING**
  (o abate também recebe a medalha com esse nome em vez de "COLATERAL").
- Código: `PIERCE` + `combat.fire` + `fx.pierceFx` em `public/index.html`; ajuste `window.ES_PIERCE = { max, mul }`.
- Testes: `node tools/test_piercing.cjs ffa|ranked|br|brr` (25 verificações).
- O jogo é contra bots (sem multiplayer em tempo real): cada disparo é resolvido uma única vez, localmente, e o resultado vale para o ranqueado.

## Segurança
- A chave fica só no servidor (`.env`, ignorado pelo git). O navegador nunca a vê.
- O servidor só repassa `text-to-3d` e `image-to-3d` e só baixa arquivos de `*.meshy.ai`.
- Limite de 30 requisições/min por IP para proteger seus créditos.
- Arquivos estáticos: `/assets/` só serve a pasta `assets/` (corrigido: antes `/assets/..%2f.env` expunha o `.env`).

## Estrutura
```
public/index.html            jogo
public/meshy-personagens.js  veste os GLBs do Meshy no esqueleto do jogo (terrorista e policial 3D)
public/meshy-texturas.js     biblioteca de texturas reais (carrega sob demanda, repinta, mapas normais)
public/meshy-studio.html     gerador de modelos (texto/imagem → 3D)
server.js                    servidor + proxy do Meshy
assets/models/               .glb (terrorista.glb, policia.glb e os gerados pelo Studio)
assets/textures/             22 materiais do Meshy (albedo + normal) e _atlas_preview.jpg
tools/optimize_glb.py        reduz a textura de um GLB do Meshy
tools/make_tileable.py       prepara as texturas do Meshy (repetição sem emenda + mapa normal)
tools/build_single.mjs       gera dist/EternalStrike2027.html (jogo num arquivo só, abre com duplo clique)
```

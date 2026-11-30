# Valvecraft v2: auditoria conceitual e plano de reconstrução

> **Base analisada (26/11/2026):** `main` em `aed2b84` (6.567 linhas TS/TSX, lidas inteiras), o WIP local não commitado de 17/05/2026 (divisão de settings, tokens `@theme`, assets da marca) e o protótipo `feat/valve-highway` (aprovado como protótipo).
> **Escopo:** conceitos, arquitetura, pedagogia e game design. Visual fica no nível de direção: a identidade (dourado, superfícies escuras, logo das válvulas) já existe e é mantida.
> **Natureza:** começou como plano. Depois do primeiro teste virou reconstrução do zero no branch `v2` (ver Status). Em 29/11 a v2 entrou na `main` e foi pra produção; a v1 está na tag `v1`.

## Status

### 29/11/2026 · v2 em produção e acompanhamento (passo 3)

**Produção:** a v2 entrou na `main` pelo PR #2 (`0b3e580`) e está em `valvecraft.vercel.app`. A v1 ficou na tag `v1`. Saíram do ar os modos Quiz e Leitura e quatro peças da v1 (voltam depois, no motor novo).

**Acompanhamento:** as outras partes da partitura importada tocam no piano junto com a do jogador.

| Entrega | Commit |
|---|---|
| Importador lê todas as vozes (acordes, segunda voz, as duas pautas do piano) em som real | `59ef206` |
| Piano Salamander (CC BY 3.0), agendado no relógio do áudio, barramento com compressor | `3bb4604` |
| Peça importada toca com acompanhamento; volume no ensaio; conferência diz quem acompanha | `de5536e` |

- **O que acompanha:** as outras partes inteiras e, da parte do jogador, o que não é a melodia dele (resto do acorde, segunda voz). Parte só de mão esquerda acompanha, mas não aparece como tocável.
- **Piano sob demanda:** uma amostra a cada terça menor, de Lá1 a Dó7 (~1,5 MB), baixada no ensaio só quando a peça tem acompanhamento. Sem piano, a peça segue com o trompete sozinho.
- **Tempo:** as notas são agendadas como o metrônomo (timer de 25 ms, 150 ms à frente). O compressor do piano olha 6 ms à frente, então a nota sai 6 ms antes pra chegar na hora.
- **Volume** do acompanhamento no ensaio, valendo na hora (não recria a partida).

Teste: coral BWV 66.6 de Bach (domínio público, corpus do music21; fica fora do repositório). Soprano no trompete e contralto, tenor e baixo no piano: 36 notas do jogador, 127 do piano, 163 sons no total, nenhum a mais. Pausa abafa o piano e a retomada volta a tocar. 180 testes.

Ainda não: cifras nas peças do repertório, volume separado do trompete e do clique, dinâmica da partitura (todas as notas do piano com a mesma força).

### 27/11/2026, tarde · ligado e sopro automático

Reclamação do Alan depois de tocar: uma tecla de sopro por nota pesa nas peças maiores, e o sopro automático duplicava som e jogava esquisito.

| Entrega | Commit |
|---|---|
| Nota ligada com o ar segurado; sopro automático refeito; entrada resolvida em ordem de tempo | `c65882f` |
| "Como tocar" explica o ligado; recorde do automático à parte | `18200b0` |

- **Ligado, como o hammer-on do Guitar Hero:** com o Espaço segurado, trocar pro dedilhado que a próxima nota pede, no tempo dela, toca a nota. Mesmo dedilhado de novo pede outro sopro, como no trompete. Na partitura importada (85 notas a 130 bpm), tocando ligado bastam 4 sopros; na Ode à Alegria, 10 de 30.
- **Dedo fora disso não toca nada.** Movimento de dedo com o ar passando que não é a próxima nota, no tempo dela, é preparação. Some a nota fantasma da troca de 1-2 pra 2-3, e quem prepara cedo (o anel aparece um tempo e meio antes) e dá língua no tempo continua valendo.
- **Causa do som duplicado:** o automático antigo atacava a cada mudança de válvula, e os dedos nunca mudam juntos. Agora o jogo dá o ar durante as notas e a língua no começo de cada uma, se os dedos estão certos; dedo atrasado toca a nota quando chega. Nota aberta não pede mais Espaço.
- **Recorde do automático separado:** é outra dificuldade (antecipar os dedos não custa nada).

Robô no Firefox, quatro jeitos de tocar (prepara cedo soprando, destacado, ligado, automático) em Ode à Alegria, Parabéns, Jingle Bells e na partitura importada: um som por nota, 100% sem erro plantado; atraso plantado vira ótimo, dedilhado errado vira erro. 175 testes.

### 27/11/2026 · Músicas novas (passo 2 do roteiro)

Partitura de fora entra no jogo: importar o `.mxl` ou `.musicxml` na biblioteca, conferir, tocar. Testado com a partitura que o Alan exportou do MuseScore (arquivo dele, com direito autoral: fica fora do repositório; os testes usam MusicXML sintético).

| Entrega | Commit |
|---|---|
| Importador de MusicXML: parser de XML próprio, uma linha melódica por parte, repetições e casas desdobradas | `66c8468` |
| Sessão recebe a Chart pronta; grade de tempos segue os compassos (compasso irregular não desalinha) | `afefe46` |
| Parte cabe no trompete (oitava sugerida, nota que sobra dobra pra dentro); compassos vazios no fim cortados | `109a299` |
| Leitura de `.mxl` (ZIP sem dependência) e partituras salvas no IndexedDB | `f952ebd` |
| "Suas partituras" na biblioteca: importar, conferir, tocar, ajustar, remover | `1b4a10f` |

159 testes. Ponta a ponta no Chrome e no Firefox: arquivo inválido dá erro claro, a conferência mostra 18 compassos e 85 notas (os 14 compassos vazios do fim saem), o robô toca as 85 notas (100% no Firefox), ajustar oitava e andamento atualiza a lista, recarregar mantém, remover leva o recorde junto, link velho volta pra biblioteca. Trocar o trompete pra Dó reescreve a peça importada um tom abaixo.

Decisões:

- **O original fica guardado.** O IndexedDB guarda o MusicXML e as escolhas (título, parte, andamento, oitava); a peça é refeita a cada abertura, então melhoria no importador vale pro que já foi salvo. localStorage não serve (limite de ~5 MB).
- **Som real como referência.** A parte guarda a própria transposição; a peça vira a escrita do trompete do jogador (Si♭ ou Dó). É o que o acompanhamento (passo 3) vai precisar.
- **Extensão:** a conferência sugere a oitava que deixa menos notas de fora; o que ainda sobrar muda de oitava nota a nota, com aviso.
- **Conferência enxuta:** título, parte (só se houver mais de uma), andamento, oitava, uma linha de resumo e os avisos recolhidos.

Ainda não: D.C., D.S., Coda e Fine (viram aviso e a peça toca direto), quiálteras desenhadas com a figura de verdade (hoje a mais próxima), segunda voz e acordes (fica a nota mais aguda), formato timewise. Pendência visual vista no teste: nome da nota sob colcheias com haste pra baixo sai um pouco mais alto que os outros.

### 26/11/2026, noite · virada: jogo novo do zero

O teste das Fases 0 e 1 reprovou a jogabilidade: não dava pra saber a hora de apertar, não havia retorno de precisão, o Ré (1-3) não contava e a tela era feia. Dois motivos:

- **O que foi testado era o protótipo** (`feat/valve-highway`, servido na porta 5174, feito em cima da `main`). Lá o Ré4 ainda exigia o slide (Shift), que é o achado A3. A correção do `v2` nunca tinha sido servida.
- **O caminho incremental não mudava nada visível.** O `v2` ainda rodava as telas da v1 com o núcleo novo por baixo.

Decisão: usar a v1 só como referência e construir o jogo novo direto, com pesquisa própria. A v1 saiu do branch. O que ficou dela: o núcleo musical (Fase 1), a tabela de dedilhados validada, os ids das peças e as chaves do localStorage.

| Entrega | Commit |
|---|---|
| Paridade com a v1 congelada em fixture (o teste sobrevive à v1) | `df565cd` |
| Partituras em ABC: parser, charts, 8 peças em 3 níveis | `9252f97` |
| Motor: entrada (válvulas + sopro), juiz por ataque, placar | `7f42364` |
| Áudio: relógio do AudioContext, sampler local, metrônomo | `09fc504` |
| Desenho: pista em PixiJS 8, pauta em VexFlow 5 | `2934123` |
| Sessão de jogo: contagem, som que segue o dedilhado, pausa | `91d4d43` |
| Telas novas e saída da v1 | `90aedd8` |
| Espaço depois de clicar num ajuste começa a partida | `be1c013` |
| Tela de jogo sob demanda (primeira tela com ~90 KB gzip) | `9d74edf` |
| Som no Firefox: sampler próprio em Web Audio, Tone.js fora; jogo segue sem som se o navegador não liberar o áudio | `212fb19` |
| Ataque casa com a nota pelo dedilhado antes do tempo (passagens rápidas) | `3727496` |
| Palco: luz no tempo da música, pista maior, pronta pra peça longa | `9f6da94` |
| Palco limpo: ensaio antes, só o palco durante, detalhes no resultado | `7dbd83d` |

Cada commit passa sozinho em typecheck, lint e testes (conferido um por um). 127 testes no total; robô de ponta a ponta (Playwright, no Chrome e no Firefox) tocando Ode à Alegria, Parabéns, Ritmo com Sol aberto e Jingle Bells com erros plantados (atraso, adiantado, dedilhado errado, nota pulada): cada um vira o julgamento esperado.

#### Como o jogo responde às três reclamações

1. **Quando apertar.** As notas descem até uma linha. Um anel fecha em volta de cada válvula pedida no último tempo e meio; a barra de sopro enche no último tempo e fecha no instante exato; a linha acende quando a nota chega. Antes de começar, contagem grande (respeita a anacruse) e metrônomo.
2. **Quanto errou.** Cada ataque mostra o julgamento e os ms ("Perfeito, 12 ms tarde"). Um medidor embaixo da pista marca cada ataque e a média, como o hit error meter do osu!. O placar mostra a tendência ao vivo e o resultado diz se você adianta ou atrasa (e sugere calibrar a latência quando a média passa de 30 ms).
3. **Ré e companhia.** O juiz usa o núcleo: Ré4 é 1-3, slide é dica e nunca requisito, e os alternativos (3 no lugar de 1-2 etc.) valem.

#### Decisões da pesquisa

- **Tempo pelo relógio de áudio.** Desenho, metrônomo e juiz leem o mesmo "agora": o relógio do `AudioContext` mapeado pro relógio da página com `getOutputTimestamp()`, que já desconta a latência de saída. Metrônomo agendado à frente, no padrão "A tale of two clocks". A tecla vale pelo `timeStamp` do evento, não pela hora em que o código rodou. A calibração mexe só na entrada. Fontes: [A tale of two clocks](https://web.dev/articles/audio-scheduling), [MDN, getOutputTimestamp](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp).
- **Válvulas preparam, sopro ataca.** Como trastes e palheta no Guitar Hero, e fiel ao trompete (dedos preparam, língua dispara). Teclas de um acorde chegam com alguns ms de diferença: 25 ms de tolerância juntam tudo num ataque só. Segurar válvulas sem soprar não pontua.
- **Janelas em ms, não em fração de tempo:** 40, 80, 130 e 180 ms (perfeito, ótimo, bom, limite do erro). A dificuldade não muda com o andamento.
- **Precisão em dois números, como no osu!:** média (tendência: cedo ou tarde) e variação típica (consistência). São coisas diferentes, e cada uma pede uma correção diferente. Fonte: [osu! wiki, Unstable rate](https://osu.ppy.sh/wiki/no/Gameplay/Unstable_rate).
- **Pista em PixiJS 8 (WebGL)** em vez de DOM ou Canvas 2D: brilho por filtro, partículas e 60 fps sem passar pelo React a cada quadro. Fonte: [PixiJS, renderers](https://pixijs.com/8.x/guides/components/renderers).
- **Pauta em VexFlow 5** com a Bravura embutida (`vexflow/bravura`): um compasso por pauta, cursor que rola com a música e notas marcadas ao vivo.
- **Pista e pauta juntas**, como o "Sheet Hero" do Sightread: a pista ensina dedilhado e tempo, a pauta ensina leitura. Fonte: [Sightread](https://synthesia-clone.pages.dev/about).
- **Cor = parcial** (região de embocadura), como no canal de referência. Nota aberta tem corpo vazado: nenhuma válvula, só o sopro.
- **Sampler próprio em Web Audio:** a amostra mais próxima tocada com outra velocidade, como o Sampler do Tone.js faz. O Tone saiu porque no Firefox ele recusa um AudioContext nativo ("param must be an AudioParam") e o som nunca carregava.
- **Resto da base:** conteúdo em ABC, zustand com persist (aproveita da v1 o tipo de trompete e a nomenclatura), HashRouter (funciona em qualquer hospedagem estática).

#### Roteiro combinado (quadro "Valvecraft v2: próximos passos")

1. **Palco limpo:** feito (`9f6da94`, `7dbd83d`). Resposta ao "excesso de informação": opções só no ensaio, detalhes só no resultado, durante a partida só a pista com combo e precisão.
2. **Músicas novas:** feito (`66c8468` a `1b4a10f`, ver 27/11). Importa MusicXML do MuseScore (o oemer gera o mesmo formato), desdobra repetições e casas, conferência antes de jogar. Faltam D.C./D.S./Coda e quiáltera desenhada de verdade.
3. **Acompanhamento:** feito pra partitura importada (`59ef206` a `de5536e`, ver 29/11). Faltam cifras no repertório e volumes do trompete e do clique.
4. **Prática por trechos:** começar de qualquer compasso, loop A-B, andamento que sobe sozinho, mapa de calor por compasso.

#### O que ficou de fora (próximos passos, em ordem)

1. **Calibração assistida.** Hoje é um controle deslizante em Ajustes; falta a tela "bata junto com o clique".
2. **Toque no celular.** Sem controles de toque ainda; abaixo de 1024 px só aparecem a pista e a pauta.
3. **Legato:** feito em 27/11 (`c65882f`). Falta mostrar na pista quais notas pedem língua nova (mesmo dedilhado ou depois de pausa) e ler a ligadura de expressão da partitura.
4. **Modos Leitura e Dedilhado** (as outras células da matriz da seção 3.1) e o modo espera.
5. **Progresso como log** (seção 4.4). Hoje só existe o recorde de precisão por peça.
6. **Repertório:** as 10 peças da v1 com ritmo real, mais cantigas de domínio público.
7. **Peso:** o VexFlow com a fonte embutida tem ~470 KB gzip, baixado só na tela de jogo.

As seções depois do Status são a auditoria original. Conceitos e achados continuam valendo. Onde a virada mudou uma decisão: pista em PixiJS (não Canvas 2D), sem Tone.js (sampler e metrônomo direto no `AudioContext`), sem Dexie por enquanto e duas telas (Biblioteca e Jogo) em vez de cinco.

### 26/11/2026, tarde · Fases 0 e 1

Concluídas no branch `v2` (local, worktree `E:\Workspaces VScode\Valvecraft-v2`; ainda não publicado no GitHub).

| Fase | Situação | Commits |
|---|---|---|
| 0 · Fundação | feita | `cbf1b77` toolchain + Vitest · `0a55edb` CI · `3d8239d` tokens · `e72642b` este plano |
| 1 · Núcleo musical | feita | `599697c` núcleo + testes · `461d3ff` guarda de pureza · `544b27d` núcleo plugado na v1 |
| 2 · Motor | próxima | |

Decidido na execução:

- **Toolchain:** Vite 8 (Rolldown: `manualChunks` em objeto virou `codeSplitting.groups`); TS 6.0 compilou a v1 sem mudança; ESLint 10 + react-hooks 7, com as regras do React Compiler valendo cheio no código novo e como aviso nos arquivos da v1.
- **Pureza do núcleo:** `tsconfig.core.json` sem lib DOM e `no-restricted-imports` (react, react-dom, tone, vexflow) em `src/core`.
- **Alternativos aceitos:** 3 no lugar de 1-2 (Lá3, Mi4, Lá4, Dó#5, Lá5), Ré5 1-3, Mib5 2-3, Mi5 1-2 ou 3, Sol5 1-3. Todo dedilhado da tabela é conferido contra a série harmônica quando o módulo carrega.
- **Dica de slide derivada** (combinações com 1 e 3): cobre tudo que a v1 exigia, mais Fá#3/Solb3.
- **Corte mínimo aplicado na v1 do branch:** Quiz e Ritmo usam `acceptsValves`. A3 está resolvido no `v2`; a `main` continua igual.
- **Testes:** 56 (52 do núcleo, incluindo paridade com o código real da v1, e 4 da ponte). Mutação de dado confirmada: dedilhado impossível quebra no carregamento; dedilhado possível mas diferente da v1 quebra a paridade.
- **Verificado no PC do Alan** (Windows, Node 22.17): `npm run check` e `npm run build` verdes.

Pendências que havia nessa etapa:

- 14 avisos de lint em arquivos da v1. Resolvido: sumiram com ela.
- Bundle: 545 kB de app + 980 kB de VexFlow. Resolvido em parte: VexFlow 5 e a tela de jogo sob demanda (a biblioteca abre com ~90 KB gzip).
- Ambiente local com `omit=dev` e `NODE_ENV=production` globais no npm: os comandos e o CI usam `npm ci --include=dev`. Continua valendo.

## Resumo

- **Defeito de maior valor: o Modo Ritmo não mede ritmo.** O juiz recompensa *estado* (válvulas seguradas), não *ataque*. Segurar o dedilhado antes da janela vale "Perfeito", notas repetidas saem de graça e a duração nunca é avaliada. E o repertório não tem colcheia, pausa, ponto ou ligadura: Parabéns e Amazing Grace (valsas em 3/4) estão como semínimas em 4/4, e Twinkle troca as mínimas por notas repetidas.
- **Eixo implícito: a articulação (o "sopro").** O código já separa "preparar as válvulas" de "disparar a nota", mas cada modo faz isso de um jeito. Promover o sopro a entrada de primeira classe conserta juiz, nota aberta, nota repetida e sustain com uma regra só, e é fiel ao instrumento: dedos preparam, língua e ar disparam.
- **Modelo novo:** os 3 modos são 3 células da mesma matriz. **Exercício = estímulo × resposta × tempo × ajuda.** Um motor de sessão, um juiz, uma pontuação, um registro de progresso.
- **Corte mínimo:** Fases 0 e 1 (fundação + núcleo musical puro com testes). Invisível na UI, risco quase nulo, e já elimina 3 tabelas de enarmonia divergentes, 3 comparações de dedilhado com 2 políticas e a regra de slide que muda conforme o dispositivo. O núcleo pode até ser plugado na v1 e corrigir isso em produção antes de qualquer tela nova.
- **Recomendação:** reconstruir em branch `v2` no mesmo repo, núcleo primeiro (TS puro e testado), UI depois. A `main` só é trocada na paridade e com migração do localStorage.

---

## 0. A ideia e o espaço

A promessa do README: *"Treine dedilhado, leitura e tempo no trompete direto no seu navegador."* São três habilidades que ligam três representações da mesma nota, mais o tempo:

```
pauta (o que se lê)  ⇄  válvulas (o que os dedos fazem)  ⇄  som (o que se ouve)
                              + tempo (quando)
```

O que já existe (todos apps nativos de celular):

| App | O que faz | O que ensina pro Valvecraft |
|---|---|---|
| [tonestro](https://apps.apple.com/us/app/-/id1509615186) | escuta o trompete pelo microfone, feedback de ritmo e afinação, Bb e C, acompanhamento | o modo "trompete real" é o padrão do mercado pago |
| [Trumpet Trainer](https://apps.apple.com/app/id6785914116) (2026) | segurar as válvulas certas enquanto a nota soa, pontuação em tempo real, loops com acordes | acompanhamento harmônico faz o treino virar música |
| [Trumpet Songs](https://apps.apple.com/us/app/-/id1476976520) | simulador ou trompete real, curso estruturado, opção de solfejo | trilha de progressão + solfejo têm público |
| [Trumpet+](https://apps.apple.com/us/app/trumpet/id444478538) | play-along animado, controle de andamento, esconder nomes e dedilhados | ajuda graduada é recurso central |

**Onde o Valvecraft pode ser melhor:** web (zero instalação), PT-BR e solfejo de primeira classe, prática silenciosa (sem instrumento, em qualquer lugar) **e**, no futuro, prática com o trompete real no mesmo app; pedagogia explícita (parciais, articulação, ajuda graduada medida); conteúdo aberto em arquivo de texto.

---

## 1. Os conceitos

| Conceito | Quem escreve | Quem lê | Natureza |
|---|---|---|---|
| **Instrumento** (dedilhados, transposição, extensão) | autor, dado versionado | juiz, pauta, pista, áudio, dicas | referência estática |
| **Peça** (notas, pausas, ligaduras, compasso, armadura, andamento) | autor de conteúdo ou gerador (escala, sorteio) | relógio, juiz, pauta, pista, áudio | imutável durante a sessão |
| **Exercício** (estímulo, resposta, tempo, ajuda) | jogador no setup, ou a trilha | motor de sessão | configuração (valor) |
| **Sessão** (relógio, entradas, julgamentos, placar) | motor: entrada × relógio × peça | HUD, feedback, resultado | efêmera, derivada |
| **Progresso** (tentativas, domínio por nota, recordes) | cada tentativa, em append | seleção adaptativa, telas de progresso, recordes | histórico persistente + agregados derivados |
| **Preferências** (Bb/C, nomenclatura, teclas, áudio, latência) | jogador | todos | configuração persistente |

O que a tabela expõe no código atual:

- **Progresso** tem 3 escritores com 3 políticas: o Quiz grava um recorde global, o Ritmo grava por música e a Leitura não grava nada.
- **Sessão** existe 3 vezes (`useGameEngine`; `RhythmModeScreen` + `usePlaybackEngine` + `useHitDetection`; estado inline em `NoteReadingScreen`), cada uma com pontuação, sequência e precisão próprias.
- **Instrumento** está espalhado: `fingeringMap`, 3 tabelas de enarmonia, 2 fábricas de `Note`, tabela de semitons e transposição dentro do hook de áudio.
- **Preferências** são lidas por tela: "Sem som" só vale no Quiz e a nomenclatura é ignorada na pauta do Ritmo.

### O eixo implícito: articulação (o sopro)

No trompete, os dedos **preparam** a nota e a língua/ar **dispara**. O código respeita essa distinção sem nunca nomeá-la, e por isso a reimplementa de forma diferente em cada lugar:

| Lugar | Como "dispara" hoje |
|---|---|
| Quiz | segura as válvulas e aperta Espaço (`useKeyboardInput.ts:98`) |
| Ritmo, nota com válvula | não dispara: vale o estado das válvulas dentro da janela (`useHitDetection.ts:92-104`) |
| Ritmo, nota aberta | Espaço vira "segurar nota aberta", com listener próprio (`RhythmModeScreen.tsx:132-145`) |
| Toque | válvula vira interruptor liga/desliga (`TouchValveControls.tsx:57`), e por isso o Ritmo nunca ganhou toque |

Promovido a entrada de primeira classe (`sopro: ataque | soltura`, separado de `válvulas`), uma regra cobre tudo:

- nota = válvulas corretas **no instante do ataque**, e o tempo é julgado pelo ataque;
- nota aberta = sopro sem válvula (o caso especial some);
- nota repetida = novo ataque, como a língua real;
- duração = manter o sopro (sustain julgável);
- Quiz = ataque sem janela de tempo;
- "sopro automático" (o comportamento atual) vira uma **ajuda** para iniciantes, não a regra.

---

## 2. Achados, do mais grave ao menos grave

### A1. O Modo Ritmo não mede ritmo · crítico

- **Juiz por estado:** dentro da janela, basta o dedilhado estar correto (`useHitDetection.ts:92-104`). Quem já segura as válvulas quando a janela abre leva "Perfeito" com offset de -0,22 batida. Duas notas iguais seguidas (Sol Sol) são acertadas segurando uma vez só.
- **Sem gradação:** na prática só existem perfeito, miss e dedilhado errado. `getJudgment` devolve perfeito para tudo até ±0,22 batida (`useHitDetection.ts:51-54`). Não há "bom" nem "adiantado/atrasado".
- **Duração ignorada:** o som sustenta, mas soltar cedo não custa nada.
- **Contagem irregular:** são 3 cliques por `setInterval` (`RhythmModeScreen.tsx:199-216`), e a primeira nota só chega 3 batidas depois do último clique. O clique de pré-contagem do motor nunca dispara: a guarda `>= 0` em `usePlaybackEngine.ts:125` deixa `RhythmModeScreen.tsx:81-82` morto. Não há metrônomo durante a música.
- **Relógio de interface:** o tempo avança por `setState` dentro do `requestAnimationFrame` (`usePlaybackEngine.ts:118`), então a tela inteira re-renderiza a cada frame, e o juiz roda num `useEffect` depois do render (`RhythmModeScreen.tsx:180`). A precisão fica presa ao frame e ao agendamento do React, e não existe calibração de latência (fone Bluetooth atrasa o som de forma perceptível).
- **Conteúdo sem ritmo:** as 10 peças usam só durações de 1, 2 e 4 batidas. Nenhuma tem colcheia, pausa, ponto ou ligadura, e 7 das 10 são só semínimas. Parabéns pra Você (`data/sheets/index.ts:248-257`) e Amazing Grace (`:398-407`) são valsas em 3/4 escritas em 4/4. Twinkle troca as mínimas de "star" e "are" por notas repetidas (`:297-350`), o que altera a melodia. O tipo nem permite pontuada ou quiáltera (`types/sheet.ts:21`).

**Impacto:** o pilar "tempo" da promessa não é treinado nem medido.

### A2. Três janelas de tempo, e a tela discorda do juiz · alto

| Onde | Perfeito | Bom | Miss |
|---|---|---|---|
| `types/sheet.ts:159` (exportado, nunca usado) | 0,10 | 0,20 | 0,30 |
| `useHitDetection.ts:11-16` (é o que vale) | 0,10 (ignorado) | 0,22 | 0,34 |
| `SheetMusicDisplay.tsx:473-474` (zona desenhada) | ±0,08 (verde) | ±0,22 (amarelo) | |

A faixa verde promete ±0,08 batida, mas o juiz aceita ±0,22 como perfeito. E como as janelas são em batidas, a tolerância em milissegundos muda com o andamento.

### A3. "Dedilhado correto" muda conforme o dispositivo · alto

- O slide da 3ª válvula faz parte do tipo `Fingering` (`types/index.ts:18`, cujo próprio comentário diz que é correção de afinação) e é **exigido** no teclado: Ré4, Dó#4 e Sol3 sem Shift contam como erro (`useGameEngine.ts:158-162`, `useHitDetection.ts:42-49`).
- No toque não existe botão de slide, então o app preenche o slide esperado sozinho (`GameScreen.tsx:243-250`).
- `fingeringToNoteId` ignora o slide (`noteUtils.ts:196-200`).
- O dado também é inconsistente: Fá#3 (1-2-3) está sem slide (`fingeringMap.ts:19`) e Dó#4 (1-2-3) está com (`:30`). Na prática o Fá#3 precisa de ainda mais slide.

São 3 comparações e 2 políticas: a mesma resposta vale certo no celular e errado no PC. Slide é ajuste de afinação. Deve virar **dica**, nunca requisito.

### A4. Progresso fragmentado e recordes incomparáveis · alto

- O recorde do Quiz é um número global (`App.tsx:31-35`, `:203-206`): uma partida Iniciante, só naturais e com o nome da nota visível disputa com Extremo, com acidentes e sem ajuda.
- A precisão é calculada em 5 lugares com 2 definições: por pontos no Ritmo (`RhythmModeScreen.tsx:259`, `useHitDetection.ts:177`) e por respostas no resto (`ScoreBoard.tsx:30`, `GameOverOverlay.tsx:18`, `NoteReadingScreen.tsx:129`).
- Há 3 sistemas de pontuação: tiers com bônus (`noteUtils.ts:224-234`), 100 por perfeito (`useHitDetection.ts:18-22`) e 10 + 2 × sequência (`NoteReadingScreen.tsx:111`).
- Não existe histórico por nota. O app não sabe que o jogador erra Ré4, então não consegue treinar o ponto fraco.

### A5. Instrumento espalhado, com dados divergentes · médio

- **3 tabelas de enarmonia diferentes:** `fingeringMap.ts:68` (exportada e nunca importada), `noteUtils.ts:45-66` (sem Fá#3, Sol#5 e Lá#5) e `useTrumpetAudio.ts:27-36` (outro subconjunto).
- **2 fábricas de `Note`:** `noteUtils.ts:68` e `data/sheets/index.ts:7`. O tipo `Note` guarda 4 campos que repetem a mesma informação (`id`, `name`, `octave`, `vexflowKey`).
- **Uma grafia por altura** (`fingeringMap.ts:101+`, 31 notas canônicas): o treino de leitura com acidentes nunca mostra na pauta Réb4, Ré#4, Solb4, Sol#4 nem Lá#4, que aparecem em partitura real.
- **Sem dedilhados alternativos** (ex.: 3 no lugar de 1-2 no agudo, Mi5 com 1-2): uma resposta válida vira erro.

### A6. Preferências aplicadas tela por tela · médio

- "Sem som" é ignorado no Ritmo e na Leitura, que fixam `"mono"` (`RhythmModeScreen.tsx:57-60`, `NoteReadingScreen.tsx:69-73`).
- A nomenclatura latina é ignorada nos rótulos da pauta do Ritmo (`SheetMusicDisplay.tsx:311`).
- O tipo de trompete vive em dois lugares: o ajuste global e `GameMode.trumpetType`, sincronizados à mão (`App.tsx:95`).

### A7. A ajuda não tem eixo próprio · médio

Cada tela decide quanto "entrega" da resposta. O Quiz esconde o nome da nota por padrão, com toggle. O Ritmo mostra o nome embaixo de **todas** as notas, sempre (`SheetMusicDisplay.tsx:286-314`). A Leitura revela o nome ao acertar, e a dica de dedilhado aparece depois de 2 erros. Nenhum recorde sabe quais ajudas estavam ligadas. Num app de leitura, nome sempre visível no Ritmo anula o treino.

### A8. Entrada duplicada, e ergonomia que não transfere pro instrumento · médio

- Há 3 listeners de teclado independentes: `useKeyboardInput.ts:121`, `RhythmModeScreen.tsx:145` (Espaço) e `GameScreen.tsx:156-162` (Esc).
- No teclado a válvula é "segurar"; no toque é "alternar". São dois modelos de entrada para o mesmo conceito.
- O Ritmo não tem controle de toque, então não é jogável no celular.
- O padrão Q/W/E (`controlBindings.ts:21`) usa a mão esquerda. No trompete as válvulas são da mão direita (indicador = 1, médio = 2, anelar = 3). **J/K/L** reproduz os mesmos dedos, e o treino passa a gerar memória motora útil no instrumento.

### A9. Pauta que briga com a biblioteca · médio

`SheetMusicDisplay` (550 linhas) põe a música inteira numa voz só, sem barras de compasso. Reposiciona cada nota à mão com `setXShift` para simular espaçamento proporcional (`:199-219`) e redesenha as linhas da pauta (`:264-283`). Não desenha pausas (o campo `rests` nunca é lido), não agrupa colcheias, não liga notas e não mostra armadura (nenhum uso de `Beam`, `StaveTie` ou `KeySignature`). Existe ainda uma segunda pauta, separada, para nota única (`StaffDisplay`).

### A10. Áudio externo, sem versão e sem atribuição · médio

Os samples vêm de `cdn.jsdelivr.net/gh/nbrosowsky/tonejs-instruments@master` (`useTrumpetAudio.ts:5-6`): branch `master` sem pin e dependência de CDN. A licença dos samples é [CC-BY 3.0](https://github.com/nbrosowsky/tonejs-instruments), que exige atribuição, e não há crédito no app nem no README. Além disso, nota e metrônomo compartilham o mesmo `playTokenRef`, então um clique pode cancelar uma nota pendente.

### A11. Efeitos colaterais dentro de updaters de estado · baixo (causa bug em dev)

`onBeat` e `onComplete` são chamados dentro do updater de `setCurrentBeat` (`usePlaybackEngine.ts:118-134`), e um timer é agendado dentro do updater de `setState` (`useGameEngine.ts:195-200`). Com `StrictMode`, o React executa updaters duas vezes em desenvolvimento: o `onComplete` pode rodar 2x e contar tentativas em dobro.

### A12. Entulho e comentários que mentem · baixo

- **Código morto:** o estado de tela `"result"` (`types/index.ts:66`), `TIMING_WINDOWS`/`JUDGMENT_POINTS` (`types/sheet.ts:159-175`), `getSheetsByDifficulty/Category/ById` (`data/sheets/index.ts:469-487`), `isEnharmonicOf`, e `seekToBeat`, `setBpm` e `restart`. O motor já sabe mudar o andamento, mas nenhuma UI oferece "praticar mais devagar".
- **Comentários desatualizados:** o exemplo "+400 ms" convive com a constante 1000 (`gameRules.ts:14-15` vs `:31`); o doc de `calculateScore` descreve outra fórmula (`noteUtils.ts:218-223`); "1 measure count-in" está escrito para 2 batidas (`RhythmModeScreen.tsx:66`); `calcTimeGain` usa `60_000` literal em vez de `RUN_DURATION_MS` (`noteUtils.ts:269`).
- **Duplicações:** `RANGE_OPTIONS` existe duas vezes, com rótulos diferentes ("Intermediário" vs "Médio": `QuizSetupScreen.tsx:21`, `NoteReadingScreen.tsx:18`), e há 3 textos de ajuda separados.

### A13. Sem rede de segurança e sem sistema visual · baixo hoje, alto pra reconstruir

- 0 testes e nenhum CI.
- 323 cores hex soltas (26 distintas) e 0 tokens `@theme` na `main`. Ritmo e Biblioteca usam a paleta `slate` do Tailwind (27 e 22 usos) e parecem outro app. O WIP de maio já começou os tokens (`--color-gold`, superfícies, `--font-display`), e eles entram na v2.
- Sem rotas: o voltar do navegador e o F5 perdem o estado, e nada é linkável.
- `ModeSelector` (490 linhas) mistura menu, 4 painéis de ajuste, captura de teclas e ajuda. O WIP de maio já separou isso em `settings/*`.

---

## 3. O sistema derivado

### 3.1 Exercício = estímulo × resposta × tempo × ajuda

| Estímulo \ Resposta | Nome da nota | Válvulas + sopro | Som real (microfone) |
|---|---|---|---|
| Nota na pauta | **Leitura** (hoje NoteReading) | **Dedilhado** (hoje Quiz) | tocar lendo *(futuro)* |
| Peça (pauta + pista) | | **Peça** (hoje Ritmo) | play-along real *(futuro)* |
| Som (ouvir) | Ouvido: qual nota? *(novo)* | Ouvido: qual dedilhado? *(novo)* | imitar *(futuro)* |

- **Tempo:** `livre` (sem relógio), `desafio` (60 s com ganho de tempo: a mecânica atual é boa e fica), `espera` (a peça para até a nota certa, estilo Synthesia, para aprender o dedilhado no contexto da música sem pressão) e `tempo real` (ritmo, com velocidade de 50 a 100%).
- **Ajuda** (níveis gravados em cada tentativa): nome na pauta, dedilhado na pista, cores de parcial, sopro automático, velocidade reduzida.
- As 3 telas atuais viram 3 presets. Ouvido e "espera" saem quase de graça quando o motor é único.

### 3.2 Arquitetura

```
src/
  core/                    TS puro: sem React, sem DOM, 100% testável
    music/
      pitch.ts             altura canônica {step, alter, octave} ⇄ MIDI; grafia; enarmonia
                           derivada; nomes anglo/latino com ♯ ♭; frequência
      valves.ts            válvulas como bitmask 0..7 ("1-3"); igualdade trivial
      instrument.ts        trompete Bb/C como DADO: MIDI escrito → [dedilhado principal,
                           alternativos], parcial, dica de slide, transposição
    chart/
      chart.ts             Peça: eventos (nota, pausa, ligadura) em ticks; compassos,
                           armadura e mapa de andamento
      abc.ts               parser do subconjunto ABC usado no conteúdo
      generators.ts        escalas, sorteio por faixa, drills
    engine/
      clock.ts             tempo da música pelo relógio de áudio + offset calibrado + pré-contagem
      input.ts             InputEvent { válvulas | ataque | soltura, t } com timestamp do evento
      judge.ts             JUIZ ÚNICO (janelas, ataque, sustain, espera, livre)
      scoring.ts           pontuação, tiers, precisão: UMA definição
      session.ts           peça × exercício × entradas → julgamentos
    progress/
      attempts.ts          log de tentativas (append-only)
      mastery.ts           domínio por nota e habilidade; seleção adaptativa
      records.ts           recordes por chave (exercício + faixa + ajudas)
  audio/                   Tone.js: sampler local com crédito, metrônomo no Transport,
                           acompanhamento, latência
  input/                   adaptadores: teclado, toque (segurar), gamepad e microfone depois
  render/                  fora do React no frame a frame
    highway/               pista em Canvas 2D (geometria e cores do protótipo)
    staff/                 VexFlow 5 por compasso: barras, pausas, colcheias agrupadas,
                           ligaduras, armadura; scroll por transform
  app/                     React 19: rotas, telas, store (Zustand), design system (tokens do WIP)
content/songs/*.abc        repertório em texto; metadados calculados
```

**Telas:** Início · Praticar (uma tela, layout por família) · Biblioteca · Progresso · Ajustes.

### 3.3 Antes e depois

| Item | Hoje | v2 |
|---|---|---|
| Motores de sessão | 3 | 1 + presets |
| Juízes / tabelas de janela | 2 / 3 | 1 / 1 |
| Sistemas de pontuação | 3 | 1 |
| Cálculos de precisão | 5 (2 definições) | 1 |
| Políticas de persistência de progresso | 3 | 1 (log de tentativas) |
| Tabelas de enarmonia | 3 (divergentes) | 0 (derivada) |
| Fábricas de nota | 2 | 1 |
| Comparações de dedilhado | 3 (2 políticas) | 1 (bitmask; slide nunca exigido) |
| Renderizadores de pauta | 2 | 1 |
| Componentes de válvula | 3 (indicador, toque, linha da pista) | 1 (mostra e recebe toque) |
| Listeners de teclado | 3 | 1 camada de entrada |
| Textos de ajuda | 3 | 1 fonte |
| Telas | 7 estados (1 morto) | 5 rotas |
| Cores hex soltas em componentes | 323 | ~0 (tokens) |
| Re-renders do React por frame no Ritmo | a tela inteira | 0 (canvas lê o relógio) |
| Testes | 0 | núcleo coberto + smoke E2E |

---

## 4. Mudanças estruturais (módulos únicos, com regra escrita)

### 4.1 Juiz único · `core/engine/judge.ts`

Regra de precedência, documentada no próprio módulo:

1. Só um **ataque** julga uma nota. Com "sopro automático" ligado, a mudança de válvulas gera um ataque sintético.
2. O ataque é casado com a nota pendente mais próxima dentro da janela de miss. Fora dela, é "ataque extra": não pune no modo educativo e conta no desafio.
3. As válvulas são avaliadas **no instante do ataque**. Se estiverem erradas, o resultado é `dedilhado errado`, e o tempo continua informado. Se estiverem certas, o |offset| classifica: perfeito, ótimo ou bom; acima disso, miss. O sinal do offset grava "adiantado" ou "atrasado".
4. **Sustain:** soltar antes de N% da duração dá "curta" (pontuação parcial).
5. Nota sem ataque até o fim da janela é miss.
6. **Livre** (Dedilhado/Quiz): sem janelas. O ataque é a resposta, e o tempo de resposta vira qualidade (a regra atual de `classifyAnswerQuality` é mantida).
7. **Espera:** o relógio para na nota e retoma no ataque certo.

As janelas ficam em **milissegundos**, para a dificuldade não mudar com o andamento, numa tabela única que também desenha a zona na tela.

### 4.2 Instrumento como dado · `core/music`

- A chave é o MIDI escrito; a grafia é apresentação. A enarmonia é derivada, nunca tabelada.
- `dedilhados: Valves[]` guarda o principal e os alternativos aceitos. O **parcial é derivado**: MIDI + abaixamento das válvulas = harmônico aberto. A fórmula já está validada no protótipo, e as cores do canal de referência batem com ela (Apêndice A).
- Slide vira **dica de afinação** exibida, nunca requisito. Corrige o Fá#3.
- Bb e C mudam só a transposição do som (escrito → real: -2 semitons no Bb), como hoje.
- A família de válvulas como dado deixa porta aberta pra cornet e flugelhorn (mesma tabela), sem prometer nada agora.

### 4.3 Relógio de áudio · `core/engine/clock.ts`

- O tempo da música vem do relógio do `AudioContext` (Transport do Tone.js), mais o offset de latência do usuário.
- Metrônomo e pré-contagem são agendados no Transport, sem `setInterval`.
- O visual lê o relógio no próprio rAF. O React recebe eventos (julgamentos), não frames.
- Uma tela de calibração (bater junto com o clique) gera o offset.

### 4.4 Progresso como log · `core/progress`

- Cada tentativa grava `{nota, estímulo, resposta, correta, latênciaMs, offsetMs, ajudas, exercícioId, ts}`.
- Domínio por nota, recordes e precisão são **derivados** do log, com uma função cada.
- A chave de recorde é `exercício + faixa + ajudas`.
- O log vai para o IndexedDB (Dexie); o localStorage fica só com as preferências.
- Log append-only com id e timestamp já fica pronto para sincronizar um dia, sem backend agora.

### 4.5 Conteúdo como arquivo · `content/songs/*.abc`

- Peças em ABC: texto, diff legível, padrão aberto, com parser próprio do subconjunto usado e testes.
- Metadados (extensão, densidade rítmica, notas usadas, dificuldade sugerida) são calculados, não digitados. `totalMeasures` e `measure` deixam de ser digitados (hoje estão certos, mas são redundantes).
- Repertório PT-BR de domínio público (cantigas de roda, hinos e marchas antigas) entra junto com as 10 peças migradas.

### 4.6 Renderização fora do React · `render/`

- **Pista em Canvas 2D:** o protótipo em DOM provou a geometria. O canvas tira o custo de layout e libera brilho e partículas.
- **Pauta com VexFlow 5 por compasso:** scroll por `transform` lido do relógio. Uma pauta serve tanto para a nota única quanto para a peça.

---

## 5. Mapa de-para

| Hoje | Vira | Ação |
|---|---|---|
| `data/fingeringMap.ts` (140) | `core/music/instrument.ts` + `pitch.ts` | funde; corrige Fá#3; ganha alternativos; enarmonia tabelada morre |
| `utils/noteUtils.ts` (273) | `pitch.ts` (nomes, frequência), `chart/generators.ts` (faixas, sorteio), `engine/scoring.ts` (pontos, qualidade, ganho de tempo) | divide |
| `utils/gameRules.ts` (87) | `engine/rules/desafio.ts` | mantém a mecânica; corrige comentários |
| `hooks/useGameEngine.ts` (243) | `engine/session.ts` + preset Dedilhado | funde |
| `hooks/usePlaybackEngine.ts` (237) | `engine/clock.ts` | reescreve, com a mesma API (play, pause, seek, bpm) |
| `hooks/useHitDetection.ts` (188) | `engine/judge.ts` | reescreve; aproveita a janela educativa, a distinção miss × dedilhado errado e a finalização após a janela |
| `useKeyboardInput.ts` (131) + listener de Espaço do Ritmo + Esc do `GameScreen` | `input/keyboard.ts` | funde |
| `TouchValveControls.tsx` (146) | `input/touch.ts` + componente de válvulas único | reescreve: segurar em vez de alternar; aproveita multi-toque e deslizar |
| `utils/controlBindings.ts` (177) + `useControlBindings.ts` | `input/bindings.ts` | mantém sanitização e conflito; `submit` vira `sopro`; storage v1 → v2 |
| `hooks/useTrumpetAudio.ts` (292) | `audio/sampler.ts`, `audio/metronome.ts`, `audio/latency.ts` | divide; aproveita o sustain com teto e o aviso de áudio bloqueado |
| `useLocalStorage.ts`, `NomenclatureContext.tsx` | store Zustand com persist + migração | morre (substituído) |
| `types/index.ts`, `types/sheet.ts` | tipos em `core/*` | reescreve; `TIMING_WINDOWS`, `JUDGMENT_POINTS` e `"result"` morrem |
| `data/sheets/index.ts` (487) | `content/songs/*.abc` | reescreve com ritmo real; ids mantidos |
| `ModeSelector.tsx` (490) | Início + Ajustes (base: `settings/*` do WIP) | divide |
| `QuizSetupScreen` (346) + seletor de faixa da Leitura | setup único de exercício | funde |
| `GameScreen` (285) + `NoteReadingScreen` (236) + `RhythmModeScreen` (462) | tela Praticar | funde |
| `SheetSelector` (327) | Biblioteca | mantém a ideia (filtros); refaz |
| `StaffDisplay` (156) + `SheetMusicDisplay` (550) | `render/staff` | funde |
| `ValveIndicator` (111) + `TouchValveControls` + linha da pista | componente Válvulas único | funde |
| `ValveHighway` (protótipo) | `render/highway` (canvas) | reescreve; aproveita geometria, cores por parcial e trilho do slide |
| `ScoreBoard`, `HeatBar`, `FeedbackOverlay`, `GameOverOverlay` | HUD + Resultado genéricos | funde; tiers Ritmo/Combo/Foco/Blitz mantidos |
| `HelpModal` + 3 textos de ajuda | onboarding + ajuda de uma fonte só | funde |
| WIP: `ui/Button`, `ui/SettingOption`, `RhythmHUD`, `RhythmPhaseControls`, tokens `@theme`, assets SVG/PNG | design system v2 | aproveita |

### O que não muda

- **Conhecimento de domínio:** valores da tabela de dedilhados (exceto a correção documentada de Fá#3/Solb3), regra de transposição do Bb, nomes latinos, mecânica do Desafio (60 s, ganho de tempo com decaimento, tiers), lógica de sanitização e conflito de teclas.
- **IDs das peças** (`c-major-scale` … `amazing-grace`), para os recordes migrarem.
- **Chaves do localStorage**, lidas e migradas, nunca descartadas: `valvecraft:trumpetType`, `valvecraft:nomenclature`, `valvecraft:audioMode`, `valvecraft:controls:v1` (`submit` vira `sopro`), `valvecraft:rhythmBestResults`, `valvecraft:highScore` e `valvecraft:bestStreak` (viram "recorde legado do Desafio"), e `valvecraft:rhythmView` (do protótipo).
- **Stack base:** React + TS + Vite + Tailwind + Tone.js + VexFlow, só com versões novas. Deploy na Vercel. PT-BR. Bb e C.
- **Identidade:** paleta dourada e superfícies do WIP, logo, marca e válvulas em SVG.

---

## 6. Sequenciamento e risco

| Fase | Entrega | Valor | Risco | Visível |
|---|---|---|---|---|
| **0 · Fundação** | branch `v2`; Vite 8, TS 6, Tailwind 4.3 com os tokens do WIP; Vitest; ESLint; CI no GitHub Actions; preview na Vercel; estrutura de pastas | habilita tudo | baixo | não |
| **1 · Núcleo musical** | `core/music` (pitch, valves, instrument, parciais, nomes) + testes de paridade com a v1 | alto: resolve A3 e A5 | quase nulo | não |
| **2 · Motor** | relógio de áudio, entrada unificada com sopro, juiz único, pontuação única, sessão; testes com fluxos de entrada simulados | muito alto: resolve A1 e A2 | médio (sensação de timing) | não |
| **3 · Render** | pista em canvas, pauta VexFlow 5 por compasso, calibração de latência | alto | médio | sim |
| **4 · Conteúdo** | parser ABC; 10 peças migradas com ritmo correto; exercícios rítmicos (colcheia, pausa, ponto, ligadura); cantigas de domínio público | alto | baixo | sim |
| **5 · App e paridade** | rotas, tela Praticar única, Biblioteca, Ajustes (do WIP), toque com "segurar", PWA, migração do localStorage; **troca da `main`** | alto | médio | sim |
| **6 · Progresso** | log de tentativas, domínio por nota, seleção adaptativa, recordes por chave, resultado com histograma adiantado/atrasado, trilha de aprendizado | alto (pedagogia) | baixo | sim |
| **7 · Música** | acompanhamento com acordes, samples locais com crédito, velocidade de 50 a 100%, loop A-B, modo espera | médio a alto | médio | sim |
| **8 · Trompete real** | microfone: ataque + altura (pitchy em AudioWorklet), com fone obrigatório | diferencial | alto | sim |

**Corte mínimo recomendado: Fases 0 e 1.** Resolvem defeitos reais (A3 e A5) com risco quase nulo e criam a base testada que o resto precisa. Se quiser o ganho já em produção, a v1 pode trocar as 3 comparações de dedilhado pela função do núcleo (slide vira dica): é uma mudança de poucas linhas, coberta pelos testes de paridade.

**Parar é legítimo.** Parar depois da Fase 1, ou da 2, é uma decisão válida: a v1 continua no ar e nada visível quebra. O risco real de reescrever é ficar meses sem nada novo publicado, com duas versões para manter. Por isso a troca da `main` só acontece na Fase 5, com paridade, e cada fase fecha com algo testado e mergeável no branch `v2`.

### Critério de aceite (verificável)

1. CI verde em `typecheck`, `lint`, `test` e `build`.
2. **Paridade de dedilhado:** para cada uma das 42 entradas do `fingeringMap` da v1, o dedilhado principal da v2 tem as mesmas válvulas. A única diferença esperada é que o slide deixa de ser requisito (e o Fá#3 passa a ter dica de slide).
3. **Parciais:** a tabela do Apêndice A é reproduzida em teste.
4. **Juiz**, com fixtures de entrada simulada sobre "Ode à Alegria":
   - segurar 1-2 antes da janela, sem sopro → miss;
   - Sol Sol com um ataque só → 1 acerto + 1 miss;
   - ataque 40 ms depois → "ótimo, atrasado";
   - soltar na metade de uma mínima → "curta";
   - ataques nos tempos exatos → 100% perfeito.
5. **Conteúdo:** "Ode à Alegria" lida do `.abc` tem as mesmas 16 alturas e os mesmos `startBeat` da v1.
6. **Migração:** um snapshot das chaves da v1 carrega na v2 sem perda (recordes por peça preservados pelo id).
7. **E2E (Playwright):** abrir a peça e simular as teclas nos tempos certos dá ≥ 95% de perfeitos; sem teclas, dá 0%.

---

## 7. Decisões abertas (com a minha recomendação; sem resposta, sigo com elas)

1. **Onde:** branch `v2` no mesmo repo, preview por PR na Vercel, troca da `main` na paridade. *Trade-off:* um repo novo seria mais limpo, mas perderia o histórico e o deploy.
2. **Formato de conteúdo:** subconjunto ABC com parser próprio. *Trade-off:* manter um parser pequeno vs puxar o `abcjs` inteiro só para parsear. MusicXML entra depois, como importação.
3. **Teclas padrão:** J/K/L para as válvulas e Espaço para o sopro, com Q/W/E como preset alternativo.
4. **WIP de maio:** aproveitar tokens, assets e a divisão de settings na v2, sem commitar o WIP na v1.
5. **Samples:** copiar para o repo com atribuição CC-BY agora; gravar samples do teu próprio trompete depois (direito total e som com cara de Valvecraft).
6. **Microfone:** entra no roadmap como Fase 8, depois do núcleo estável.
7. **Layout:** tela de prática mobile-first em retrato (o formato do canal de referência), com o teclado continuando de primeira classe no desktop.

---

## 8. Stack proposta (versões conferidas no npm em 26/11/2026)

- **Base:** React 19.3; Vite 8.4 + `@vitejs/plugin-react` 6.3; Tailwind 4.3 com `@theme`; TypeScript 6.0. O `typescript-eslint` 8.74 aceita TS < 6.1, então o TS 7 fica para quando o lint acompanhar.
- **Música:** Tone.js 15.1 (sampler e Transport); VexFlow 5.11 (sobe da 4, com mudança de import e de carregamento de fontes).
- **Estado e dados:** Zustand 5.1 (store + persist com migração versionada); Dexie 4.4 (log de progresso); React Router 8.5 (rotas simples).
- **Qualidade:** Vitest 5.1 (núcleo); Playwright 1.65 (smoke E2E); `vite-plugin-pwa` 2.0 (instalável e offline, com samples em cache).
- **Depois:** pitchy 4.1 (detecção de altura pelo método McLeod) para o modo microfone; Gamepad API.

---

## Apêndice A · parciais (fixture de teste)

Fórmula: `parcial = harmônico aberto em (MIDI escrito + abaixamento)`, com válvula 1 = 2 semitons, 2 = 1 e 3 = 3. Validada nas 42 entradas da v1, sem lacunas:

| Parcial | Harmônico aberto | Notas (escritas) | Cor |
|---|---|---|---|
| 2º | Dó4 | Fá#3 … Dó4 | azul profundo |
| 3º | Sol4 | Dó#4 … Sol4 | ciano |
| 4º | Dó5 | Sol#4 … Dó5 | amarelo |
| 5º | Mi5 | Dó#5 … Mi5 | laranja |
| 6º | Sol5 | Fá5 … Sol5 | rosa |
| 8º | Dó6 | Sol#5 … Dó6 | violeta |

O 7º parcial (Sib5) não aparece nos dedilhados padrão. Nas capturas do canal de referência: Dó4 em azul profundo; Ré#4, Mi4, Fá4, Fá#4 e Sol4 em ciano; Lá4 em amarelo. Bate com a tabela.

## Apêndice B · repertório da v1 (para a migração)

| id | Compasso declarado | Durações usadas | Problema |
|---|---|---|---|
| `c-major-scale`, `g-major-scale`, `f-major-scale` | 4/4 | só semínima | ok para escala |
| `rhythm-exercise-1` | 4/4 | 1, 2, 4 | sem subdivisão |
| `ode-to-joy-simple` | 4/4 | só semínima | simplificada, ok |
| `hot-cross-buns` | 4/4 | 1, 2 | ok |
| `twinkle-twinkle` | 4/4 | só semínima | mínimas viraram notas repetidas |
| `when-the-saints` | 4/4 | 1, 2, 4 | anacruse sem pausa desenhada |
| `parabens` | 4/4 | só semínima | é 3/4 com pontuada |
| `amazing-grace` | 4/4 | só semínima | é 3/4 |

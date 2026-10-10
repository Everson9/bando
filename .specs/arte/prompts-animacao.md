# Prompts das folhas de animação (fase 2)

Gerado por `scripts/arte-prompts-animacao.js`. Cada personagem tem **11 folhas**: 8 de movimento comum + 3 dos especiais. Cada folha é uma imagem 1536×1024 com **6 quadros** numa grade 3×2 (células de 512×512, o tamanho do quadro no jogo).

Como gerar cada folha no Codex:

1. Anexe **só** a folha-modelo do personagem (`modelo.png`, caminho em cada seção). Não use a foto original: a folha-modelo é a referência que trava rosto e roupa.
2. Cole o prompt do bloco.
3. Salve no caminho indicado em "Salvar em".

Depois, `python scripts/arte-recortar.py <slug>` corta os 6 quadros de cada folha, tira o magenta e alinha os pés no chão (y=480).

Onde fica cada coisa:
- Folha-modelo (anexar): `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\<slug>\modelo.png`
- Folhas geradas (salvar): `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\<slug>\folhas\<acao>.png`
- Quadros recortados (o script cria): `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\<slug>\<acao>\<slug>_<acao>_01.png`

---

## 01 — Júlio Balestrin

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Frames 1-3: entrance intro — flexing a double-biceps pose. Frames 4-6: victory celebration — front lat spread pose shouting. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### supino-humano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\supino-humano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Human Bench Press: 1) lunging forward with both arms reaching, 2) grabbing an invisible opponent at chest height, 3) lifting it over the head with both arms straight, 4) arms bent lowering it (rep), 5) arms straight pressing it up again, 6) throwing it forward. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pre-treino

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\pre-treino.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: Pre-workout: 1) pulling out a shaker bottle, 2) drinking with the head back, 3) finishing, crushing the bottle, 4) roaring with veins popping, 5) energized stance trembling, 6) energized stance trembling (slight variation, loops with 5). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-dia-de-perna

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\balestrin\folhas\super-dia-de-perna.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy and slow: wide base, big powerful movements. Animation: SUPER Leg Day: 1) planting the feet wide, 2) deep squat, 3) standing up explosively, 4) deep squat again, 5) jumping up high, 6) landing in a squat slamming the ground. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 03 — Bistecone

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Frames 1-3: entrance intro — waving at the camera like starting a live stream. Frames 4-6: victory celebration — pointing at the camera with both hands, huge smile. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chat-spam

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\chat-spam.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Chat Spam: 1) holding up a phone, 2) typing fast with both thumbs, 3) typing, excited, 4) thrusting the phone forward, 5) arm extended forward commanding, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### donate-surpresa

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\donate-surpresa.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: Surprise Donation: 1) startled by a notification sound, 2) pointing up at the sky, 3) looking up expectant, 4) catching a box above the head, 5) opening the box, 6) shocked reaction. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-raid

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\bistecone\folhas\super-raid.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Fast and expressive, streamer energy with big gestures. Animation: SUPER Raid: 1) shouting with hands cupped around the mouth, 2) both arms raised calling the crowd, 3) jumping celebrating, 4) pointing forward commanding the charge, 5) ducking and covering the head, 6) frozen dramatic pose like a screenshot. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 02 — Renato Cariani

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Frames 1-3: entrance intro — pulling the lab goggles down over the eyes. Frames 4-6: victory celebration — arms crossed, satisfied nod. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### formula-molecular

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\formula-molecular.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Molecular Formula: 1) pulling a glass vial from the pocket, 2) shaking the vial, 3) winding up to throw, 4) throwing overhand, 5) follow-through, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### aula-na-lousa

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\aula-na-lousa.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: Blackboard Lesson: 1) raising a piece of chalk, 2) writing in the air in front of him, 3) writing, 4) tapping the air firmly with the chalk, 5) standing behind the (invisible) board with arms crossed, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-reacao-em-cadeia

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\cariani\folhas\super-reacao-em-cadeia.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Strong and precise, confident teacher posture. Animation: SUPER Chain Reaction: 1) pointing forward with the index finger, 2) drawing a line in the air, 3) drawing a second line, 4) snapping the fingers, 5) shielding the face with the forearm, 6) confident pose adjusting the goggles. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 04 — Eddie Murphy

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Frames 1-3: entrance intro — laughing and pointing at the opponent. Frames 4-6: victory celebration — laughing hysterically with the hand on the belly. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### risada

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\risada.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Stunning Laugh: 1) inhaling, chest up, 2) starting to laugh, 3) laughing harder, head back, 4) laughing at full volume, mouth wide open, 5) bent over laughing, 6) wiping a tear, back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### troca-de-personagem

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\troca-de-personagem.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: Character Swap: 1) spinning, 2) spinning faster (blurred), 3) jumping up high, 4) falling belly-first, 5) belly slam on the ground, 6) bouncing back up. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-burro

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\eddie-murphy\folhas\super-burro.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Comic, very expressive face, loose and playful movements. Animation: SUPER Talking Donkey: 1) whistling with fingers, 2) looking to the side expectant, 3) gesturing wildly while talking, 4) talking, hands on hips, 5) talking, arms spread, 6) exhausted, shrugging. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 05 — Keanu Reeves

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Frames 1-3: entrance intro — buttoning the suit jacket, serious stare. Frames 4-6: victory celebration — quiet nod, hands at the sides. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### lapis

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\lapis.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Pencil: 1) pulling a pencil from the inner jacket pocket, 2) holding it like a knife, 3) aiming, 4) throwing it forward, 5) follow-through, 6) back to guard. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### bullet-time

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\bullet-time.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: Bullet Time: 1) parry stance, 2) leaning back, 3) leaning far back almost horizontal (Matrix dodge), 4) springing back up, 5) fast counter palm strike, 6) back to guard. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-john-wick

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\keanu\folhas\super-john-wick.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Technical and economical, calm precise movements. Animation: SUPER John Wick: 1) crouching to pet a dog (not drawn), 2) standing, cold stare, 3) elbow strike, 4) spinning back kick, 5) judo throw motion, 6) final pose adjusting the cuffs. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 07 — Jesus

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Frames 1-3: entrance intro — arms opening in a gentle blessing. Frames 4-6: victory celebration — serene smile, hands together. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar-sobre-aguas

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\andar-sobre-aguas.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Walking on Water: 1) palm lowered toward the ground, 2) stepping forward calmly, 3) gliding pose, 4) gliding pose (variation), 5) gliding pose (loops with 3), 6) stopping, serene. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### multiplicacao

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\multiplicacao.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: Multiplication: 1) raising both hands, 2) looking up, 3) hands glowing, holding bread, 4) tossing bread forward gently, 5) hand over the heart (healing), 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-outra-face

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jesus\folhas\super-outra-face.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Calm and serene, no gratuitous aggression; defensive open-palm martial style. Animation: SUPER Turn the Other Cheek: 1) calm stance, eyes closed, 2) waiting stance (loop), 3) taking a hit, head turned, 4) turning back, glowing, 5) pushing both palms forward releasing light, 6) serene pose. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 08 — Ryan Gosling

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Frames 1-3: entrance intro — chewing the toothpick, slow stare. Frames 4-6: victory celebration — leaning back, hands in jacket pockets. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### palito

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\palito.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Toothpick: 1) taking the toothpick from the mouth, 2) holding it between fingers, 3) flicking it forward, 4) follow-through, 5) putting a new one in the mouth, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### escorpiao

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\escorpiao.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: Scorpion Jacket: 1) lowering the body, 2) dashing forward, 3) dashing (stretched), 4) raising the foot, 5) stomping down hard, 6) recovery. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-literally-me

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\ryan-gosling\folhas\super-literally-me.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cool and contained, minimal expression, economical movements. Animation: SUPER Literally Me: 1) turning the head to stare straight at the viewer, 2) cracking the knuckles, 3) slow heavy punch, 4) slow elbow, 5) slow knee strike, 6) walking away, back turned showing the scorpion. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 09 — Marina Silva

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Frames 1-3: entrance intro — adjusting the blazer, determined look. Frames 4-6: victory celebration — raising a fist, confident smile. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### floresta-em-pe

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\floresta-em-pe.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Standing Forest: 1) kneeling, palm on the ground, 2) palm pressing, 3) rising with the arm lifting upward, 4) arm raised high, 5) holding, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### cipo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\cipo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: Vine Whip: 1) arm pulled back, 2) whipping motion forward, 3) arm fully extended, 4) pulling back hard with both hands, 5) holding tight, 6) releasing. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-demarcacao

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\marina-silva\folhas\super-demarcacao.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Firm and natural gestures, controlled and grounded. Animation: SUPER Demarcation: 1) raising both arms, 2) arms wide open, 3) commanding gesture forward, 4) both hands pulling, 5) arms crossing, 6) final pose, chin up. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 10 — João Gomes

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Frames 1-3: entrance intro — tipping the cap, big smile. Frames 4-6: victory celebration — dancing piseiro steps. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### laco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\laco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Cowboy Lasso: 1) swinging a lasso above the head, 2) swinging (variation), 3) throwing forward, 4) arm extended, 5) pulling back with both hands, 6) coiling the rope. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pisada-piseiro

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\pisada-piseiro.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: Piseiro Stomp: 1) dance step, 2) dance step (other foot), 3) lifting the knee high, 4) stomping hard on the ground, 5) dance step, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-vaquejada

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\joao-gomes\folhas\super-vaquejada.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Cowboy and piseiro dance body language, bouncy rhythm. Animation: SUPER Vaquejada: 1) whistling, 2) jumping as if mounting (horse not drawn), 3) riding pose, 4) riding pose leaning forward, 5) grabbing and pulling down forward, 6) landing, tipping the cap. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 11 — Peter Griffin

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Frames 1-3: entrance intro — scratching the belly, goofy smile. Frames 4-6: victory celebration — laughing with the head back. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### joelho-ralado

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\joelho-ralado.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Scraped Knee: 1) falling down, 2) sitting holding the knee, 3) hissing in pain, eyes shut, 4) still hissing (loops with 3), 5) sudden surprise punch from the ground, 6) getting up. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### barrigada

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\barrigada.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: Belly Roll: 1) crouching, 2) curling into a ball, 3) rolling (ball), 4) rolling (rotated), 5) bouncing out of the roll, 6) standing up. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-galinha

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\peter-griffin\folhas\super-galinha.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Heavy comic tank, exaggerated weight, long comedic pauses. Animation: SUPER Chicken Fight: 1) angry face, rolling up the sleeves, 2) fists up, 3) wild punch, 4) getting hit, head snapped, 5) tackling forward, 6) exhausted, panting. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 12 — Chico Science

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Frames 1-3: entrance intro — adjusting the sunglasses, nodding to a beat. Frames 4-6: victory celebration — dancing with arms in the air. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### alfaia

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\alfaia.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Alfaia Drum: 1) raising drumsticks over a bass drum strapped to the chest, 2) hitting, 3) hitting other side, 4) both sticks high, 5) strong hit, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### caranguejo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\caranguejo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: Brainy Crab: 1) crouching, 2) hands as if releasing something on the ground, 3) pointing forward, 4) dancing sideways like a crab, 5) dancing, 6) celebrating. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-manguebeat

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\chico-science\folhas\super-manguebeat.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Rhythmic, every move synced to percussion, mangue beat swagger. Animation: SUPER Manguebeat: 1) planting a satellite antenna pole into the ground, 2) stepping back, 3) dancing to the beat, 4) dancing (variation), 5) spinning, 6) final pose arms crossed. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 13 — Caneta Azul (Manoel Gomes)

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Frames 1-3: entrance intro — holding up the blue pen proudly. Frames 4-6: victory celebration — singing with the hand on the chest. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### caneta-azul

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\caneta-azul.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Blue Pen: 1) pulling out the blue pen, 2) showing it, 3) winding up, 4) throwing it forward, 5) follow-through, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### azul-caneta

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\azul-caneta.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: Pen Blue: 1) spinning the blue pen in the fingers, 2) behind the back, 3) winding up from below, 4) underhand throw forward, 5) follow-through, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-hit-viral

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\caneta-azul\folhas\super-hit-viral.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Simple and repetitive on purpose, comic timing. Animation: SUPER Viral Hit: 1) hand on the chest, eyes closed, 2) singing passionately, 3) singing, arm extended, 4) singing (variation), 5) pointing at the opponent, 6) final pose holding the pen up. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 14 — Sung Jin-Woo

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Frames 1-3: entrance intro — eyes glowing purple, coat flaring. Frames 4-6: victory celebration — turning away with the coat flowing. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### adaga-kamish

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\adaga-kamish.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Kamish Dagger: 1) drawing the dagger, 2) sinking low into a shadow stance, 3) dashing forward (blur), 4) slashing, 5) reappearing upright, 6) sheathing the dagger. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### autoridade-soberano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\autoridade-soberano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: Ruler's Authority: 1) extending an open hand, 2) fingers clawed, 3) lifting the hand up, 4) holding it up, 5) slamming the hand down, 6) closing the fist. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-arise

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\jin-woo\folhas\super-arise.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: Very fast and cold, dark presence, sharp movements. Animation: SUPER Arise: 1) kneeling, one hand on the ground, 2) head down, 3) standing up slowly, 4) eyes glowing, saying the word, 5) pointing forward commanding, 6) final pose, coat flaring. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

---

## 15 — Nami

Anexar: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\modelo.png`

### idle

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\idle.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### andar

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\andar.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### pulo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\pulo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### defesa-dano

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\defesa-dano.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: 1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### soco

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\soco.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### chute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\chute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return). Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### nocaute

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\nocaute.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: 1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### intro-vitoria

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\intro-vitoria.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Frames 1-3: entrance intro — spinning the staff, water swirling. Frames 4-6: victory celebration — twirling with the staff raised. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### prisao-aquatica

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\prisao-aquatica.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Aqua Prison: 1) spinning the staff, 2) spinning faster, 3) aiming the staff forward, 4) thrusting the staff, 5) follow-through, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### fluxo-refluxo

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\fluxo-refluxo.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: Ebb and Flow: 1) channeling with the staff raised, 2) pointing forward, 3) releasing, 4) arm extended, 5) receiving energy back, glowing, 6) back to stance. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

### super-maremoto

Salvar em: `C:\Users\Mauro Aguiar\Desktop\meuapppfoda\assets\personagens\nami\folhas\super-maremoto.png`

```text
Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines. Character: She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking. Animation: SUPER Tidal Wave: 1) raising the staff high, 2) spinning it overhead, 3) slamming it toward the ground, 4) arms wide, commanding, 5) holding, 6) recovering. Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.
```

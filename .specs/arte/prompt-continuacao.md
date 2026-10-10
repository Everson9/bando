# Prompt de continuação (fase 2, chat do Codex)

Abrir um chat NOVO no Codex por leva (ele para sozinho a cada ~22 imagens, uns 2 personagens) e colar:

```
Continue gerando as folhas de animação do jogo de luta.

Leia C:\Users\Mauro Aguiar\Desktop\meuapppfoda\.specs\arte\prompts-animacao.md e siga as instruções do topo.
Vá na ordem do arquivo, personagem por personagem, folha por folha.
Antes de cada folha, confira se o arquivo do "Salvar em" já existe em assets\personagens\<slug>\folhas\. Se existir, pule. Gere só o que falta.
Ignore o Bob Esponja (cortado do elenco).
Para cada folha: anexe só a modelo.png daquele personagem como referência, use o prompt do bloco, salve exatamente no caminho indicado (1536x1024, fundo magenta #FF00FF).
Não pergunte nada entre uma folha e outra, só siga até acabar ou até o limite.
```

Depois de cada leva, na pasta do projeto: `python scripts/arte-recortar.py <slug>` para cada personagem que fechou 11 folhas.

// Contadores de ids provisórios. Ficam em escopo de módulo (e não no corpo dos
// componentes) para não introduzir chamadas impuras no render.

let sequenciaTemporaria = 0;
// Id temporário de grupos/opções em memória (modo criar): "t1", "t2"...
export const gerarTid = () => `t${++sequenciaTemporaria}`;

let sequenciaLocal = 1000000;
// Id local de registros criados sem banco (modo offline).
export const gerarIdLocal = () => ++sequenciaLocal;

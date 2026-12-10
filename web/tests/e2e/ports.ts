// Portas dedicadas ao E2E: não colidem com o dev (3000/3001) nem com
// serviços que já ocupam 3100/3101 nesta máquina (Docker/WSL).
export const APP_PORT = 3210;
export const STUB_PORT = 3211;

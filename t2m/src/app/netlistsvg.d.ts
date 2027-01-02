declare module "netlistsvg/built/index.js" {
  const netlistsvg: { render(skin: string, netlist: object): Promise<string> };
  export default netlistsvg;
}

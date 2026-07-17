import { runInstallerCli } from "./cli.js";

process.exitCode = runInstallerCli(process.argv.slice(2));

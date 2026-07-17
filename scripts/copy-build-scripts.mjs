import { cpSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = resolve(repositoryRoot, "src/scripts");
const destinationDirectory = resolve(repositoryRoot, "build/scripts");

rmSync(destinationDirectory, { force: true, recursive: true });
cpSync(sourceDirectory, destinationDirectory, { recursive: true });

process.stdout.write(`Copied ${sourceDirectory} to ${destinationDirectory}\n`);

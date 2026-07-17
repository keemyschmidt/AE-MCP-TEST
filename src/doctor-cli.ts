import { runDoctorCli } from "./doctor.js";

process.exitCode = runDoctorCli(process.argv.slice(2));

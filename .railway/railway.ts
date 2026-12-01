import { defineRailway, github, project, service, volume } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
//
// Migrated from railway.toml on 2026-12-01 (Railway deprecated Config as Code).
// ⚠️ The `/data` volume holds the production SQLite database. It MUST stay declared and
// mounted here — an authoring file without it plans a volume DETACH (seen on the first dry
// run). Preview with `railway config plan` before every `railway config apply`.
export const partial = "edg3";
export default defineRailway(() => {
  const data = volume("edg3-volume", { region: "sfo", sizeMB: 500 });

  const edg3 = service("edg3", {
    source: github("derrick162/edg3", { branch: "master", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "RAILPACK" },
    start: "sh scripts/start.sh",
    replicas: { "sfo": 1 },
    volumeMounts: { "/data": data },
  });

  return project("exciting-love", {
    variables: { managed: false },
    resources: [data, edg3],
  });
});

import assert from "node:assert/strict";
import { mkdtemp, readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const cliRequire = createRequire(require.resolve("firebase-tools/package.json"));

async function run() {
  const fixture = await mkdtemp(path.join(tmpdir(), "fyc-dependency-compat-"));
  try {
    await writeFile(path.join(fixture, "fixture.txt"), "Safe deployment archive fixture.");
    await writeFile(path.join(fixture, "ignored.log"), "Excluded from text-file glob.");
    const { createLocalBuildTarArchive, createSourceDeployArchive } = cliRequire("./lib/deploy/apphosting/util.js");
    const archivePath = await createLocalBuildTarArchive({ backendId: "dependency-test", localBuild: true }, fixture, ["fixture.txt"]);
    const extraction = path.join(fixture, "extracted");
    await mkdir(extraction);
    const tar = cliRequire("tar");
    await tar.extract({ file: archivePath, cwd: extraction });
    assert.equal(await readFile(path.join(extraction, "fixture.txt"), "utf8"), "Safe deployment archive fixture.");
    await rm(archivePath);

    const archiveUtils = cliRequire("archiver-utils");
    assert.deepEqual(archiveUtils.file.expand({ cwd: fixture }, ["*.txt"]), ["fixture.txt"]);
    const exegesisRequire = createRequire(cliRequire.resolve("exegesis"));
    assert.deepEqual(exegesisRequire("glob").sync("*.txt", { cwd: fixture }), ["fixture.txt"]);
    const zipPath = await createSourceDeployArchive({ backendId: "dependency-test", ignore: ["ignored.log"] }, fixture);
    assert.ok((await readFile(zipPath)).byteLength > 0);
    await rm(zipPath);

    const { PubSub } = cliRequire("@google-cloud/pubsub");
    const pubsub = new PubSub({ projectId: "demo-find-your-church", apiEndpoint: "127.0.0.1:8085" });
    const topic = pubsub.topic("dependency-test");
    assert.equal(typeof topic.createSubscription, "function");
    assert.equal(typeof topic.subscription("test-subscription").close, "function");
    await pubsub.close();

    const gaxiosRequire = createRequire(cliRequire.resolve("gaxios"));
    const { v4, validate } = gaxiosRequire("uuid");
    assert.ok(validate(v4()));
    const server = createServer((_request, response) => response.end("compatibility-ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const { request } = cliRequire("gaxios");
      const response = await request({ url: `http://127.0.0.1:${address.port}`, proxy: false });
      assert.equal(response.data, "compatibility-ok");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    const RE2 = cliRequire("re2");
    const expression = new RE2("hello", "i");
    assert.equal(expression.test("Hello"), true);
    console.log("Dependency compatibility passed: actual Firebase tar/zip builders, both glob consumers, Pub/Sub lifecycle, HTTP client, UUID v4, and native RE2.");
  } finally {
    assert.ok(path.resolve(fixture).startsWith(path.resolve(tmpdir()) + path.sep + "fyc-dependency-compat-"));
    await rm(fixture, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });

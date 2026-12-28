// Trains on a visitor's own file, inside their browser (docs/STAGE2_PLAN.md).
// A module worker with a fixed address, because its security policy is a header for this file
// (public/_headers): it can load from this site only, so the visitor's data cannot leave.
//
// Messages in:  { id, task: "read", content: File or ArrayBuffer }
//               { id, task: "values", target }
//               { id, task: "check", target, left, columns }
//               { id, task: "train", value, offerCost, saveRate }
//               { id, task: "score", content }        a second file, of current customers
//               { id, task: "contacts", threshold }   answers with a Blob, a CSV file
// Messages out: { id, step }       what is being done now
//               { id, answer }     the task's result
//               { id, refused }    the file or a choice cannot be used, and why
//               { id, failed }     a fault, not the visitor's
// To cancel, terminate the worker.

let ready = null; // Python with the project's code, started by the first message
let queue = Promise.resolve();

async function get(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address}: HTTP ${response.status}`);
  return response;
}

async function start(step) {
  step("Downloading Python");
  const { base, packages, files } = await (await get("/python/project.json")).json();
  const { loadPyodide } = await import(`${base}pyodide.mjs`);
  const py = await loadPyodide({ indexURL: base, packageBaseUrl: new URL(base, self.location.origin).href });
  step("Downloading the packages");
  const problems = [];
  await py.loadPackage(packages, { messageCallback() {}, errorCallback: (m) => problems.push(m) });
  if (problems.length) throw new Error(problems.join("; "));
  step("Starting");
  for (const [path, text] of Object.entries(files)) {
    py.FS.mkdirTree(`/app/${path.slice(0, path.lastIndexOf("/"))}`);
    py.FS.writeFile(`/app/${path}`, text);
  }
  await py.runPythonAsync(`
import sys
sys.path.insert(0, "/app/backend")
from churn_intel.own_data import OwnDataError, Session
session = Session()

def run(task, *args):
    """[answer, ""], or ["", reason] when the visitor has to change something."""
    if task in ("read", "score"):
        args = [args[0].to_bytes()]
    try:
        return [getattr(session, task)(*args), ""]
    except OwnDataError as e:
        return ["", str(e)]
`);
  return py.globals.get("run");
}

const TASKS = {
  read: (m, step, content) => [new Uint8Array(content)],
  values: (m) => [m.target],
  check: (m) => [m.target, m.left, JSON.stringify(m.columns)],
  train: (m, step) => [m.value, m.offerCost, m.saveRate, step],
  score: (m, step, content) => [new Uint8Array(content)],
  contacts: (m) => [m.threshold],
};

async function handle(message) {
  const { id, task } = message;
  const step = (name) => postMessage({ id, step: name });
  try {
    // Read here and not in the page: this is the part that cannot reach another site.
    const content = message.content && (await new Blob([message.content]).arrayBuffer());
    ready ??= start(step);
    const run = await ready;
    const result = run(task, ...TASKS[task](message, step, content));
    const [answer, refused] = result.toJs();
    result.destroy();
    if (refused) return postMessage({ id, refused });
    const value = JSON.parse(answer);
    // The list leaves as a closed file, so that the page never reads the customers in it.
    postMessage({ id, answer: task === "contacts" ? new Blob([value], { type: "text/csv" }) : value });
  } catch (e) {
    postMessage({ id, failed: String(e?.message ?? e).trim().split("\n").at(-1) });
  }
}

// One at a time, in order: "check" needs what "read" left behind, "score" what "train" did.
self.onmessage = ({ data }) => {
  queue = queue.then(() => handle(data));
};

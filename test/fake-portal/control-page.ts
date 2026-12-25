import { SITUATIONS } from "./situations";
import type { Situation } from "./situations";
import { STUDENT } from "./student";
import type { PlannedCourse } from "./student";

interface ControlState {
  readonly password: string;
  readonly planTerms: readonly {
    readonly Code: string;
    readonly PlannedCourses: readonly PlannedCourse[];
  }[];
  readonly requests: readonly string[];
  readonly situation: Situation;
}

function describeCourse(course: PlannedCourse) {
  const section = course.Section ? ` (section ${course.Section.Id})` : "";

  return `${course.CourseName}${section}${course.HasRegisteredSection === true ? ", registered" : ""}`;
}

/** Everything shown is a constant of this fake or a catalog value. */
export function renderControlPage({
  password,
  planTerms,
  requests,
  situation,
}: ControlState) {
  const buttons = Object.entries(SITUATIONS)
    .map(
      ([name, description]) => `<li>
        <form method="post" action="/fake/situation/${name}">
          <button${name === situation ? ' aria-current="true"' : ""}>${name}</button>
        </form> ${description}</li>`
    )
    .join("");
  const plan = planTerms
    .map(
      ({ Code, PlannedCourses }) =>
        `<li><b>${Code}</b> ${PlannedCourses.map(describeCourse).join(", ")}</li>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta name="viewport" content="width=device-width">
<title>Fake Self-Service</title>
<style>
body { font: 15px/1.5 system-ui; margin: 2rem auto; max-width: 48rem; padding: 0 1rem; }
ul { list-style: none; padding: 0; }
form { display: inline-block; min-width: 11rem; }
[aria-current] { font-weight: bold; outline: 2px solid; }
</style>
</head>
<body>
<h1>Fake Self-Service</h1>
<p>Not Acadia. Every person and grade here is invented.</p>
<p>Username <code>${STUDENT.username}</code>, password <code>${password}</code></p>
<h2>Situation: ${situation}</h2>
<ul>${buttons}</ul>
<form method="post" action="/fake/start-over"><button>Start over</button></form>
resets the password, the plan and the situation.
<h2>Robin's plan</h2>
<ul>${plan}</ul>
<h2>Latest requests</h2>
<pre>${requests.join("\n")}</pre>
</body>
</html>`;
}

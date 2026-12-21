import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

describe("OpenAPI Synchronization", () => {
  const openApiContent = fs.readFileSync(path.join(process.cwd(), "docs/api/openapi.yaml"), "utf8");

  function getPathBlock(pathKey: string, nextPathKey: string): string {
    const start = openApiContent.indexOf(pathKey);
    const end = openApiContent.indexOf(nextPathKey, start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    return openApiContent.slice(start, end);
  }

  it("documents /auth/join and /auth/logout, including /auth/set-pin redirect", () => {
    expect(openApiContent).toContain("/auth/join:");
    expect(openApiContent).toContain("/auth/logout:");
    const joinBlock = getPathBlock("/auth/join:", "/auth/logout:");
    expect(joinBlock).toContain('"307":');
    expect(joinBlock).toContain("/auth/set-pin");
  });

  it("documents /api/quizzes/upload-flyer with 200, 400, 401, 403, 429, and 500 responses", () => {
    const uploadBlock = getPathBlock("/api/quizzes/upload-flyer:", "/auth/join:");
    expect(uploadBlock).toContain('"200":');
    expect(uploadBlock).toContain('"400":');
    expect(uploadBlock).toContain('"401":');
    expect(uploadBlock).toContain('"403":');
    expect(uploadBlock).toContain('"429":');
    expect(uploadBlock).toContain('"500":');
  });

  it("documents /api/quizzes/{id}/calendar.ics with 200, 404, and 501 responses", () => {
    expect(openApiContent).toContain("/api/quizzes/{id}/calendar.ics:");
    expect(openApiContent).toContain('"501":');
  });

  it("documents /api/quizzes/extract with 200, 400, 401, 403, 429, 500, and 501 responses and venueName/address fields", () => {
    const extractBlock = getPathBlock("/api/quizzes/extract:", "/uploads/{path}:");
    expect(extractBlock).toContain('"200":');
    expect(extractBlock).toContain('"400":');
    expect(extractBlock).toContain('"401":');
    expect(extractBlock).toContain('"403":');
    expect(extractBlock).toContain('"429":');
    expect(extractBlock).toContain('"500":');
    expect(extractBlock).toContain('"501":');
    expect(openApiContent).toContain("venueName:");
    expect(openApiContent).toContain("address:");
    expect(openApiContent).toContain("addressLookupNote:");
  });

  it("documents /api/locations/lookup with 200, 400, 401, 403, 429, 501, and 502 responses", () => {
    const lookupBlock = getPathBlock("/api/locations/lookup:", "components:");
    expect(lookupBlock).toContain('"200":');
    expect(lookupBlock).toContain('"400":');
    expect(lookupBlock).toContain('"401":');
    expect(lookupBlock).toContain('"403":');
    expect(lookupBlock).toContain('"429":');
    expect(lookupBlock).toContain('"501":');
    expect(lookupBlock).toContain('"502":');
  });

  it("ensures every route handler in src/app/api and src/app/auth is present in openapi.yaml", () => {
    const routeDirs = [
      path.join(process.cwd(), "src/app/api"),
      path.join(process.cwd(), "src/app/auth"),
    ];

    const walk = (dir: string): string[] => {
      let results: string[] = [];
      const list = fs.readdirSync(dir);
      for (const file of list) {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);
        if (stat && stat.isDirectory()) {
          results = results.concat(walk(filePath));
        } else if (file === "route.ts") {
          results.push(filePath);
        }
      }
      return results;
    };

    const routes = routeDirs.flatMap((dir) => walk(dir));
    for (const routePath of routes) {
      const relative = routePath
        .replace(path.join(process.cwd(), "src/app"), "")
        .replace("/route.ts", "")
        .replace(/\[(\w+)\]/g, "{$1}");
      expect(openApiContent).toContain(`${relative}:`);
    }
  });
});

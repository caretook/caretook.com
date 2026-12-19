import { describe, expect, it } from "vitest";
import { arrivalFor, sourceOf, startArrival, takeArrival, withArrival } from "./arrival";

const from = (referrer: string, host = "example.com", loaded = "navigate") =>
  sourceOf({ referrer, host, loaded });

describe("sourceOf", () => {
  it("names an outside site without its port, www or path", () => {
    expect(from("https://example.org/search?q=private")).toBe("example.org");
    expect(from("https://WWW.Example.org:8443/a")).toBe("example.org");
  });

  it.each([
    ["https://example.com/about", "example.com"],
    ["https://www.example.com/", "example.com:443"],
    ["https://example.com/", "www.example.com"],
    ["https://demo.example.com/", "example.com"],
    ["https://example.com/", "demo.example.com"],
  ])("counts %s on %s as our own site", (referrer, host) => {
    expect(from(referrer, host)).toBe("none");
  });

  it("drops a host's trailing dot", () => {
    expect(from("https://example.org./")).toBe("example.org");
    expect(from("https://example.com./", "example.com")).toBe("none");
  });

  it("doesn't take a lookalike host for our own", () => {
    expect(from("https://badexample.com/", "example.com")).toBe("badexample.com");
  });

  it.each([
    "",
    "not a url",
    "http://intranet/",
    "http://192.0.2.7/",
    "http://[2001:db8::1]/",
    "android-app://com.example.reader/",
    "https://bad_name.example.org/",
  ])("says unknown for %j", (referrer) => {
    expect(from(referrer)).toBe("unknown");
  });

  it.each(["reload", "back_forward"])("isn't an arrival on %s", (loaded) => {
    expect(from("https://example.org/", "example.com", loaded)).toBe("none");
    expect(from("", "example.com", loaded)).toBe("none");
  });
});

describe("the arrival in the address", () => {
  it("travels beside the rest of the query and comes off again", () => {
    for (const search of ["", "?utm_source=news%20letter&flag"]) {
      const carried = withArrival(search, "example.org");
      expect(takeArrival(carried)).toEqual({ source: "example.org", search });
    }
  });

  it("replaces an arrival already there", () => {
    expect(withArrival("?arrived=example.net&a=1", "unknown")).toBe("?a=1&arrived=unknown");
  });

  it.each(["Foo", "other", "192.0.2.7", "bad_name.example.org"])(
    "says unknown for %j, which the call refuses",
    (value) => {
      expect(takeArrival(`?arrived=${value}&a=1`)).toEqual({ source: "unknown", search: "?a=1" });
    },
  );

  it("leaves a query without one as it is", () => {
    expect(takeArrival("?arrivedAt=1")).toEqual({ source: null, search: "?arrivedAt=1" });
  });
});

describe("arrivalFor", () => {
  it("gives the source once", () => {
    startArrival("/about", "example.org");
    expect(arrivalFor("/about")).toBe("example.org");
    expect(arrivalFor("/about")).toBe("none");
  });

  it("is used up by another page", () => {
    startArrival("/about", "example.org");
    expect(arrivalFor("/faq")).toBe("none");
    expect(arrivalFor("/about")).toBe("none");
  });
});

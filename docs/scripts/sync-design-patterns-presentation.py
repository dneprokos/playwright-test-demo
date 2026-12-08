"""Refresh selected code excerpts and review corrections without rebuilding the deck.

Run from the repository root: python docs/scripts/sync-design-patterns-presentation.py
Uses only Python's standard library. Preserves slide IDs, assets, layouts and notes.
"""
from copy import deepcopy
from pathlib import Path
import posixpath
import re
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[2]
DECK = ROOT / "docs/Design Patterns in playwright-test-demo.pptx"
NS = {
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
for prefix, uri in NS.items():
    ET.register_namespace(prefix, uri)


def text_of(element):
    return "".join(node.text or "" for node in element.findall(".//a:t", NS))


def replace_text(slide, old, new):
    for paragraph in slide.findall(".//a:p", NS):
        value = text_of(paragraph)
        if old in value and new not in value:
            nodes = paragraph.findall(".//a:t", NS)
            nodes[0].text = value.replace(old, new)
            for node in nodes[1:]:
                node.text = ""


def source_excerpt(file, start, end):
    source = (ROOT / file).read_text(encoding="utf-8")
    return source[source.index(start):source.index(end, source.index(start))].rstrip()


def compact(code):
    """Drop blank lines so excerpts fit the slide height."""
    return "\n".join(line for line in code.splitlines() if line.strip())


def code_shape(slide, code, font_size=1200, keep_box=False):
    """Replace a code screenshot with editable text at the same slide position.

    keep_box keeps the screenshot's own x/width, for slides with a caption column beside the code.
    """
    tree = slide.find("p:cSld/p:spTree", NS)
    picture = next(pic for pic in tree.findall("p:pic", NS)
                   if pic.find("p:nvPicPr/p:cNvPr", NS).get("name", "").startswith("code-"))
    position = list(tree).index(picture)
    identity = picture.find("p:nvPicPr/p:cNvPr", NS)
    shape = ET.Element(f"{{{NS['p']}}}sp")
    nonvisual = ET.SubElement(shape, f"{{{NS['p']}}}nvSpPr")
    ET.SubElement(nonvisual, f"{{{NS['p']}}}cNvPr", {
        "id": identity.get("id"), "name": "code-current-source",
        "descr": "Editable code excerpt refreshed from repository source",
    })
    ET.SubElement(nonvisual, f"{{{NS['p']}}}cNvSpPr", {"txBox": "1"})
    ET.SubElement(nonvisual, f"{{{NS['p']}}}nvPr")
    properties = ET.SubElement(shape, f"{{{NS['p']}}}spPr")
    transform = deepcopy(picture.find("p:spPr/a:xfrm", NS))
    if not keep_box:
        transform.find("a:off", NS).set("x", "548640")
        transform.find("a:ext", NS).set("cx", "8138160")
    properties.append(transform)
    fill = ET.SubElement(properties, f"{{{NS['a']}}}solidFill")
    ET.SubElement(fill, f"{{{NS['a']}}}srgbClr", {"val": "202020"})
    body = ET.SubElement(shape, f"{{{NS['p']}}}txBody")
    ET.SubElement(body, f"{{{NS['a']}}}bodyPr", {"wrap": "none", "lIns": "100000", "tIns": "50000"})
    ET.SubElement(body, f"{{{NS['a']}}}lstStyle")
    for line in code.splitlines():
        paragraph = ET.SubElement(body, f"{{{NS['a']}}}p")
        run = ET.SubElement(paragraph, f"{{{NS['a']}}}r")
        run_properties = ET.SubElement(run, f"{{{NS['a']}}}rPr", {"lang": "en-US", "sz": str(font_size)})
        run_fill = ET.SubElement(run_properties, f"{{{NS['a']}}}solidFill")
        ET.SubElement(run_fill, f"{{{NS['a']}}}srgbClr", {"val": "E8E8E8"})
        ET.SubElement(run_properties, f"{{{NS['a']}}}latin", {"typeface": "Consolas"})
        ET.SubElement(run, f"{{{NS['a']}}}t").text = line
    tree.remove(picture)
    tree.insert(position, shape)


def main():
    with zipfile.ZipFile(DECK) as archive:
        infos = archive.infolist()
        files = {info.filename: archive.read(info.filename) for info in infos}
    slides = {int(re.search(r"slide(\d+)", name).group(1)): ET.fromstring(data)
              for name, data in files.items() if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)}
    # Normalize the comparison label even if a previous substring replacement repeated it.
    for paragraph in slides[48].findall(".//a:p", NS):
        if re.fullmatch(r"Singleton(?: / Multiton)+", text_of(paragraph)):
            nodes = paragraph.findall(".//a:t", NS)
            nodes[0].text = "Singleton / Multiton"
            for node in nodes[1:]:
                node.text = ""

    corrections = {
        2: [("GoF creational patterns in the repo", "Creational patterns: GoF and POSA3")],
        4: [("Seven sources of patterns used in this repo", "Pattern sources used in this repo; Pooling: POSA3 (2004)")],
        5: [("Base page & fragment, config loader, @step decorator, builders, route commands",
             "Base page & fragment, config loader, @step, builders, route commands, object pool")],
        6: [("Bold = used in the repo (10 of 23)", "Bold = used or adapted (10 of 23); @step is a method wrapper")],
        21: [("GoF creational", "Creational")],
        25: [("Defaults from Faker: every run gets unique, valid data.",
              "Faker supplies plausible defaults. Random values can collide."),
             ("Faker supplies plausible defaults. Random values can collide.",
              "Faker defaults plus a UUID username: no collisions. Live tests delete the users they create.")],
        31: [("Role-based checks (200 / 401) take one line each.",
              "Role-based checks (200 / 400 / 401 / 403) take one line each; POST /genres is admin only.")],
        37: [("Runs everywhere, including CI. Checks the framework: login flow, Bearer headers, context cleanup",
              "Checks login flow and Bearer headers locally and in CI; fixtures own context cleanup")],
        40: [("Singleton ensures a class has only one instance and provides a global access point to it. In Playwright that means one instance per worker process.",
              "Singleton exposes one instance per process. Here loadConfig caches one frozen configuration per .env path: a Multiton.")],
        41: [("One instance per .env file.", "One instance per .env file; a conflicting schema throws.")],
        43: [("Immutable or stateless", "Scope and shared state"),
             ("Config is frozen; SqlConnectionPool is stateless and expensive. No shared mutable state between tests.",
              "Config is frozen. SQL pools hold mutable connections; share by config and close at worker teardown.")],
        46: [("withX() changes only the copy.", "withX() changes only the copy; the frozen registry entry refuses it.")],
        48: [("Singleton", "Singleton / Multiton"), ("Key (.env file)", "Key (config file / SQL config)")],
        51: [("Decorator attaches extra behaviour to an object or method without changing its code. Here: a TypeScript 5 method decorator.",
              "GoF Decorator wraps objects behind a common interface. Here @step wraps a method with reporting: a related language mechanism."),
             ("GoF Structural (1994) · TC39 stage-3 decorators", "GoF inspiration; implemented with TypeScript 5 method decorators")],
        67: [("Playwright already covers these", "Why we did not add more patterns"),
             ("Token caching is already handled by AuthTokenCache.",
              "AuthTokenCache meets the caching need; a cache alone is not a GoF Proxy.")],
        68: [("In Playwright, a Singleton is one per worker process. Keep it immutable; use fixtures for lifecycle.",
              "A Singleton is process-local; this config cache is keyed. Keep config immutable and use fixtures for lifecycle.")],
        73: [("acquire() reuses, creates up to maxSize, or waits. release() resets it and hands it on.",
              "The FIFO dispatcher reserves capacity during creation and reset; failures reject borrowers. See source for lifecycle details.")],
        75: [("~40 checks, 3 tabs. use() always releases; drain() closes every tab.",
              "All checks settle before drain(); queued borrowers are rejected and late returns are destroyed."),
             ("All checks settle before drain(); queued borrowers are rejected and late returns are destroyed.",
              "~40 checks, 3 tabs. drain() rejects queued borrowers and waits for borrowed tabs to come back.")],
    }
    for index, replacements in corrections.items():
        for old, new in replacements:
            replace_text(slides[index], old, new)

    # Keep definition text readable: red pattern name followed by white explanation.
    for index, lead in ((40, "Singleton"), (51, "GoF Decorator")):
        for paragraph in slides[index].findall(".//a:p", NS):
            value = text_of(paragraph)
            if not value.startswith(lead + " "):
                continue
            first = paragraph.find("a:r", NS)
            style = deepcopy(first.find("a:rPr", NS))
            ending = paragraph.find("a:endParaRPr", NS)
            if ending is not None:
                paragraph.remove(ending)
            for run in list(paragraph.findall("a:r", NS)):
                paragraph.remove(run)
            for text, color in ((lead, "F02010"), (value[len(lead):], "FFFFFF")):
                run = ET.SubElement(paragraph, f"{{{NS['a']}}}r")
                run_style = deepcopy(style)
                for fill in list(run_style.findall("a:solidFill", NS)):
                    run_style.remove(fill)
                fill = ET.SubElement(run_style, f"{{{NS['a']}}}solidFill")
                ET.SubElement(fill, f"{{{NS['a']}}}srgbClr", {"val": color})
                run.append(run_style)
                ET.SubElement(run, f"{{{NS['a']}}}t").text = text
            if ending is not None:
                paragraph.append(ending)

    # On a second run these editable shapes have no picture: regenerate in place.
    # Reuse the text shape as a temporary picture carrying its existing position.
    for index in (10, 25, 41, 46, 60, 73, 75):
        tree = slides[index].find("p:cSld/p:spTree", NS)
        for shape in tree.findall("p:sp", NS):
            identity = shape.find("p:nvSpPr/p:cNvPr", NS)
            if identity is not None and identity.get("name") == "code-current-source":
                picture = ET.Element(f"{{{NS['p']}}}pic")
                nonvisual = ET.SubElement(picture, f"{{{NS['p']}}}nvPicPr")
                nonvisual.append(deepcopy(identity))
                picture.append(deepcopy(shape.find("p:spPr", NS)))
                tree.insert(list(tree).index(shape), picture)
                tree.remove(shape)

    login = "_project-herokuapp-components-tests/pages/login-page/login-page.ts"
    code_shape(slides[10], "// pages/login-page/login-page.ts (excerpt)\nexport default class LoginPage extends BasePage {\n"
               "  // Locators set in the constructor: #username, #password, h4.subheader, ...\n" +
               compact(source_excerpt(login, '  @step("Login to application")', "  async getWelcomeMessage")) + "\n" +
               compact(source_excerpt(login, '  @step("Verify that user was logged in")', "\n}")) + "\n}", 850, keep_box=True)
    builder = "services-rest-api/builders/petstore-user-builder.ts"
    code_shape(slides[25], "// " + builder + "\n" +
               compact(source_excerpt(builder, "export function uniqueUsername", "\n/**")) + "\n" +
               compact(source_excerpt(builder, "export class PetstoreUserBuilder", "    static buildMany")) +
               "\n    // buildMany(), withUsername(), withName(), withEmail(), ...\n}", 800, keep_box=True)
    config = "framework/configuration/app-config.ts"
    code_shape(slides[41], "// " + config + " (excerpt)\n" +
               compact(source_excerpt(config, "export function loadConfig", "    dotenv.config(")) +
               "\n    // first call: load .env, validate with Joi, freeze, cache { config, rules }\n}", 1000)
    prototype = "services-rest-api/stubs/ninja-pizza/ninja-pizza-product.ts"
    code_shape(slides[46], "// " + prototype + " (excerpt)\n" +
               compact(source_excerpt(prototype, "export class NinjaPizzaProductPrototype", "    withId(id")) +
               "\n    // withId(), withTitle(), withPrice() start with this.mutable()\n}", 1050)
    command = source_excerpt("framework/network/route-actions.ts",
                             "    protected async handle(route: Route): Promise<void> {\n        const response = await route.fetch();",
                             "/** Answer with")
    code_shape(slides[60], "// framework/network/route-actions.ts (excerpt)\n"
               "export class LogAndContinue extends RouteAction {\n"
               "    // constructor({ redactKeys?, maxLength?, log? }): secrets never reach the log\n" +
               compact(command), 900)
    acquire = source_excerpt("framework/pools/object-pool.ts", "    async acquire()", "    async release(")
    use = source_excerpt("framework/pools/object-pool.ts", "    async use<R>", "    stats()")
    code_shape(slides[73], "// framework/pools/object-pool.ts (excerpts)\n" + acquire + "\n" + use, 1050)
    smoke = source_excerpt("_project-herokuapp-components-tests/tests/design_patterns/posa/object-pool.browser-tabs.tests.ts",
                           "        const settled =", "        //Assert\n        const errors")
    code_shape(slides[75], "// object-pool.browser-tabs.tests.ts (excerpt)\n" +
               "\n".join(line[8:] if line.startswith("        ") else line for line in smoke.splitlines()), 1050)

    presentation = ET.fromstring(files["ppt/presentation.xml"])
    relationships = ET.fromstring(files["ppt/_rels/presentation.xml.rels"])
    targets = {rel.get("Id"): posixpath.normpath("ppt/" + rel.get("Target")) for rel in relationships}
    order = presentation.find("p:sldIdLst", NS)
    pool_ids = [item for item in order if targets[item.get(f"{{{NS['r']}}}id")] in
                {f"ppt/slides/slide{index}.xml" for index in range(71, 76)}]
    for item in pool_ids:
        order.remove(item)
    comparison = next(item for item in order if targets[item.get(f"{{{NS['r']}}}id")] == "ppt/slides/slide48.xml")
    insert_at = list(order).index(comparison)
    for offset, item in enumerate(pool_ids):
        order.insert(insert_at + offset, item)

    for number, item in enumerate(order, 1):
        target = targets[item.get(f"{{{NS['r']}}}id")]
        index = int(re.search(r"slide(\d+)", target).group(1))
        for shape in slides[index].findall(".//p:sp", NS):
            off = shape.find("p:spPr/a:xfrm/a:off", NS)
            if off is not None and int(off.get("y", "0")) > 4_600_000 and text_of(shape).isdigit():
                shape.find(".//a:t", NS).text = str(number)

    for index, slide in slides.items():
        files[f"ppt/slides/slide{index}.xml"] = ET.tostring(slide, encoding="utf-8", xml_declaration=True)
    files["ppt/presentation.xml"] = ET.tostring(presentation, encoding="utf-8", xml_declaration=True)
    with tempfile.NamedTemporaryFile(dir=DECK.parent, suffix=".pptx", delete=False) as temporary:
        temporary_path = Path(temporary.name)
    try:
        with zipfile.ZipFile(temporary_path, "w") as archive:
            for info in infos:
                archive.writestr(info, files[info.filename])
        with zipfile.ZipFile(temporary_path) as archive:
            assert archive.testzip() is None
            for name in archive.namelist():
                if name.endswith(".xml"):
                    ET.fromstring(archive.read(name))
        temporary_path.replace(DECK)
    finally:
        temporary_path.unlink(missing_ok=True)
    print(f"Updated {len(slides)} slides: {DECK.name}")


if __name__ == "__main__":
    main()

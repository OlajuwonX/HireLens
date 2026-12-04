import type { FormField } from "../execution/fields";

export function inspectDocument(): FormField[] {
  const SKIP = new Set(["hidden", "submit", "button", "reset", "image", "search"]);
  const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

  const UPLOAD_HINT = /^(choose (a )?file|drag|drop|browse|upload( file)?$|or\b|no file)/i;

  const nearbyText = (element: HTMLElement) => {
    let node = element.parentElement;

    for (let depth = 0; node && depth < 3; depth += 1, node = node.parentElement) {
      const line = (node.innerText ?? "")
        .split("\n")
        .map(clean)
        .find((text) => text && !UPLOAD_HINT.test(text));

      if (line) return line.slice(0, 200);
    }

    return "";
  };

  const labelFor = (element: HTMLElement) => {
    const id = element.getAttribute("id");
    const explicit = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    const wrapping = element.closest("label");
    const labelledBy = element.getAttribute("aria-labelledby");
    const legend = element.closest("fieldset")?.querySelector("legend");

    if (element.getAttribute("type") === "radio" && legend) {
      return clean(legend.textContent);
    }

    return clean(
      explicit?.textContent ||
        element.getAttribute("aria-label") ||
        (labelledBy ? document.getElementById(labelledBy)?.textContent : "") ||
        wrapping?.textContent ||
        element.getAttribute("placeholder") ||
        nearbyText(element),
    );
  };

  const selectorFor = (element: HTMLElement) => {
    const id = element.getAttribute("id");
    const name = element.getAttribute("name");

    if (id) return `#${CSS.escape(id)}`;
    if (name && document.querySelectorAll(`[name="${CSS.escape(name)}"]`).length === 1) return `[name="${CSS.escape(name)}"]`;

    const tag = element.getAttribute("data-hirelens-field") ?? String(tagged++);

    element.setAttribute("data-hirelens-field", tag);

    return `[data-hirelens-field="${tag}"]`;
  };

  let tagged = document.querySelectorAll("[data-hirelens-field]").length;

  const seenRadios = new Set<string>();
  const fields: FormField[] = [];

  for (const element of Array.from(document.querySelectorAll<HTMLElement>("input, select, textarea"))) {
    const type = (element.getAttribute("type") ?? "").toLowerCase();
    const tag = element.tagName.toLowerCase();

    if (SKIP.has(type) || element.hasAttribute("disabled")) {
      continue;
    }

    const name = element.getAttribute("name") ?? "";

    if (type === "radio") {
      if (seenRadios.has(name)) continue;
      seenRadios.add(name);
    }

    const selector = type === "radio" ? `[name="${CSS.escape(name)}"]` : selectorFor(element);
    const label = labelFor(element);

    if (!selector) {
      continue;
    }

    const kind = tag === "select" ? "select" : tag === "textarea" ? "textarea" : type === "file" ? "file" : type === "radio" ? "radio" : type === "checkbox" ? "checkbox" : "text";
    const radios = type === "radio" ? Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`)) : [];
    const options =
      tag === "select"
        ? Array.from((element as HTMLSelectElement).options).map((option) => clean(option.textContent)).filter(Boolean)
        : radios.map((radio) => clean(document.querySelector(`label[for="${CSS.escape(radio.id)}"]`)?.textContent || radio.value));

    fields.push({
      selector,
      kind,
      label: label.replace(/\s*\*\s*$/, ""),
      required:
        element.hasAttribute("required") ||
        element.getAttribute("aria-required") === "true" ||
        /\*\s*$/.test(label),
      options,
    });
  }

  const choiceText = (element: Element) => clean(element.getAttribute("aria-label") || element.textContent);
  const yesNoButtons = (container: Element) => {
    const buttons = Array.from(container.children).filter((child) => child.tagName === "BUTTON");

    return buttons.length === 2 && buttons.every((button) => /^(yes|no)$/i.test(choiceText(button)));
  };
  const ariaGroups = Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"]')).filter(
    (group) => !group.querySelector('input[type="radio"]') && group.querySelector('[role="radio"]'),
  );
  const buttonGroups = Array.from(document.querySelectorAll<HTMLElement>("div, span, fieldset")).filter(
    (group) => yesNoButtons(group) && !group.closest('[role="radiogroup"]'),
  );

  for (const group of [...ariaGroups, ...buttonGroups]) {
    const labelledBy = group.getAttribute("aria-labelledby");
    const label = clean(
      group.getAttribute("aria-label") ||
        (labelledBy ? document.getElementById(labelledBy)?.textContent : "") ||
        group.closest("fieldset")?.querySelector("legend")?.textContent ||
        nearbyText(group),
    );
    const choices = Array.from(group.querySelectorAll('[role="radio"], button'));

    fields.push({
      selector: selectorFor(group),
      kind: "radio",
      label: label.replace(/\s*\*\s*$/, ""),
      required: group.getAttribute("aria-required") === "true" || /\*\s*$/.test(label),
      options: choices.map(choiceText).filter(Boolean),
    });
  }

  const placed = (field: FormField) => document.querySelector(field.selector);

  return fields.sort((a, b) => {
    const first = placed(a);
    const second = placed(b);

    return first && second && first !== second ? (first.compareDocumentPosition(second) & 4 ? -1 : 1) : 0;
  });
}

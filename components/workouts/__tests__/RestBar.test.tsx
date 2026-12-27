import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RestBar } from "@/components/workouts/RestBar";
import { findElements } from "./elementTree";

describe("RestBar", () => {
  it.each([
    [90, 'role="timer"', "Rest 1:30", "Skip"],
    [1, 'role="timer"', "Rest 0:01", "Skip"],
    [0, 'role="alert"', "Rest over: next set", "OK"],
  ])("with %i s left shows %s, %j and %j", (secondsLeft, role, text, button) => {
    const html = renderToStaticMarkup(<RestBar secondsLeft={secondsLeft} onDismiss={() => {}} />);

    expect(html).toContain(role);
    expect(html).toContain(text);
    expect(html).toContain(`>${button}</button>`);
  });

  it("its button dismisses the timer", () => {
    const onDismiss = vi.fn();
    const [button] = findElements(RestBar({ secondsLeft: 30, onDismiss }), (element) => element.type === "button");

    (button.props.onClick as () => void)();

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

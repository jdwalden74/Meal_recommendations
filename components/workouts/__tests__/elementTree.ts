import { type ReactElement, type ReactNode, isValidElement } from "react";

type Props = Record<string, unknown> & { children?: ReactNode };

/** Every element in `node`'s tree (not inside child components) for which `matches` is true. */
export function findElements(node: ReactNode, matches: (element: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, matches));
  if (!isValidElement<Props>(node)) return [];
  return [...(matches(node) ? [node] : []), ...findElements(node.props.children, matches)];
}

/** The one element whose aria-label is `label`. */
export function byLabel(node: ReactNode, label: string): ReactElement<Props> {
  const [found, ...more] = findElements(node, (element) => element.props["aria-label"] === label);
  if (!found || more.length) throw new Error(`expected one "${label}", found ${more.length + (found ? 1 : 0)}`);
  return found;
}

import { memo } from 'react';
import Markdown, { type Components } from 'react-markdown';

const components: Components = {
  img: ({ alt }) => alt ?? null,
};

export const NavMessageText = memo(function NavMessageText({
  text,
  formatted,
}: {
  text: string;
  formatted?: boolean;
}) {
  if (!formatted) return <div className="nav-message-text">{text}</div>;

  return <div className="nav-message-text nav-markdown">
    <Markdown skipHtml disallowedElements={['a']} unwrapDisallowed components={components}>
      {text}
    </Markdown>
  </div>;
});

import { memo } from 'react';
import Markdown, { type Components } from 'react-markdown';

const components: Components = {
  img: ({ alt }) => alt ?? null,
};

export const SophiaMessageText = memo(function SophiaMessageText({
  text,
  formatted,
}: {
  text: string;
  formatted?: boolean;
}) {
  if (!formatted) return <div className="sophia-message-text">{text}</div>;

  return <div className="sophia-message-text sophia-markdown">
    <Markdown skipHtml disallowedElements={['a']} unwrapDisallowed components={components}>
      {text}
    </Markdown>
  </div>;
});

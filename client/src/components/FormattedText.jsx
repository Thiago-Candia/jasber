import { useMemo } from "react";
import { parseMessage } from "../utils/messageFormat";

const renderNodes = (nodes) =>
  nodes.map((node, index) => {
    switch (node.type) {
      case "bold":
        return <strong key={index}>{renderNodes(node.children)}</strong>;
      case "italic":
        return <em key={index}>{renderNodes(node.children)}</em>;
      case "strike":
        return <s key={index}>{renderNodes(node.children)}</s>;
      case "code":
        return (
          <code key={index} className="message__code">
            {node.value}
          </code>
        );
      case "block":
        return (
          <pre key={index} className="message__code-block">
            <code>{node.value}</code>
          </pre>
        );
      case "link":
        return (
          <a key={index} href={node.href} target="_blank" rel="noopener noreferrer">
            {node.value}
          </a>
        );
      default:
        return node.value;
    }
  });

const FormattedText = ({ text }) => {
  const nodes = useMemo(() => parseMessage(text), [text]);

  return <>{renderNodes(nodes)}</>;
};

export default FormattedText;

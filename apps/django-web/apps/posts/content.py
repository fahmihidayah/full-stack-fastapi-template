import json
import math
import re
from typing import Any, Dict, List, Optional, Union
from urllib.parse import urlsplit

MAX_CONTENT_LENGTH = 1_000_000
EXCERPT_LENGTH = 200
WORDS_PER_MINUTE = 200

_ALLOWED_URL_SCHEMES = {"http", "https", "mailto", "tel"}
_URL_KEYS_BY_NODE_TYPE = {"link": "url", "autolink": "url", "image": "src"}
_INLINE_ELEMENT_TYPES = {"link", "autolink"}
_WHITESPACE_RE = re.compile(r"\s+")


def _is_safe_url(value: object) -> bool:
    """Return True if value is a non-empty relative URL or uses an allowed scheme."""
    if not isinstance(value, str):
        return False
    stripped = value.strip()
    if not stripped:
        return False
    scheme = urlsplit(stripped).scheme.lower()
    return scheme == "" or scheme in _ALLOWED_URL_SCHEMES


def validate_content(content: str) -> str:
    """Validate serialized Lexical JSON structure and sanitize URL schemes."""
    if not isinstance(content, str) or not content:
        raise ValueError("Content must not be blank")
    if len(content) > MAX_CONTENT_LENGTH:
        raise ValueError(
            f"Content exceeds maximum length of {MAX_CONTENT_LENGTH} characters"
        )
    try:
        data = json.loads(content)
    except (ValueError, RecursionError):
        raise ValueError("Content must be valid JSON")

    if not isinstance(data, dict):
        raise ValueError("Content must be a JSON object")

    root = data.get("root")
    if not isinstance(root, dict) or root.get("type") != "root":
        raise ValueError("Content must contain a valid Lexical root node")

    if not isinstance(root.get("children"), list):
        raise ValueError("Lexical root node must contain a children list")

    stack: List[Dict[str, Any]] = [root]
    while stack:
        node = stack.pop()
        node_type = node.get("type")
        if isinstance(node_type, str) and node_type in _URL_KEYS_BY_NODE_TYPE:
            url_key = _URL_KEYS_BY_NODE_TYPE[node_type]
            if not _is_safe_url(node.get(url_key)):
                raise ValueError(
                    f"Node of type '{node_type}' contains an invalid or unsafe URL"
                )

        if "children" in node:
            children = node["children"]
            if not isinstance(children, list):
                raise ValueError("Lexical node children must be a list")
            for child in reversed(children):
                if not isinstance(child, dict):
                    raise ValueError("Lexical node children must be objects")
                stack.append(child)

    return content


def plain_text_to_lexical(text: str) -> str:
    """Wrap plain text paragraphs into a valid serialized Lexical JSON document."""
    paragraphs = [p.strip() for p in text.splitlines() if p.strip()]
    children = []
    for paragraph in paragraphs:
        children.append(
            {
                "type": "paragraph",
                "version": 1,
                "children": [
                    {
                        "type": "text",
                        "version": 1,
                        "text": paragraph,
                    }
                ],
            }
        )
    if not children:
        children.append({"type": "paragraph", "version": 1, "children": []})
    return json.dumps({"root": {"type": "root", "version": 1, "children": children}})


def normalize_web_content(raw_content: str) -> str:
    """Accept either valid Lexical JSON or plain text (wrapping plain text into Lexical JSON)."""
    stripped = (raw_content or "").strip()
    if not stripped:
        raise ValueError("Content must not be blank")
    if stripped.startswith("{"):
        return validate_content(stripped)
    return validate_content(plain_text_to_lexical(stripped))


def extract_text(content: str) -> str:
    """Extract normalized plain text from serialized Lexical JSON in document order."""
    try:
        data = json.loads(content)
    except (ValueError, RecursionError):
        return ""

    if not isinstance(data, dict):
        return ""
    root = data.get("root")
    if not isinstance(root, dict):
        return ""

    parts: List[str] = []
    stack: List[Union[Dict[str, Any], str]] = [root]
    while stack:
        item = stack.pop()
        if isinstance(item, str):
            parts.append(item)
            continue

        node_type = item.get("type")
        text = item.get("text")
        if isinstance(text, str):
            parts.append(text)
        elif node_type == "linebreak":
            parts.append(" ")

        children = item.get("children")
        if isinstance(children, list):
            is_block = node_type not in _INLINE_ELEMENT_TYPES
            if is_block:
                parts.append(" ")
                stack.append(" ")
            for child in reversed(children):
                if isinstance(child, dict):
                    stack.append(child)

    return _WHITESPACE_RE.sub(" ", "".join(parts)).strip()


def extract_paragraphs(content: str) -> List[str]:
    """Extract paragraph strings from serialized Lexical JSON for clean HTML display."""
    try:
        data = json.loads(content)
    except (ValueError, RecursionError):
        return [content] if content else []

    if not isinstance(data, dict) or not isinstance(data.get("root"), dict):
        return [content] if content else []

    root = data["root"]
    children = root.get("children")
    if not isinstance(children, list):
        return []

    paragraphs: List[str] = []
    for block in children:
        if not isinstance(block, dict):
            continue
        text = extract_text(json.dumps({"root": {"type": "root", "children": [block]}}))
        if text:
            paragraphs.append(text)
    return paragraphs


def build_excerpt(text: str, length: int = EXCERPT_LENGTH) -> Optional[str]:
    """Build a word-boundary truncated excerpt with trailing ellipsis."""
    if not text:
        return None
    if len(text) <= length:
        return text
    truncated = text[:length]
    if " " in truncated:
        truncated = truncated.rsplit(" ", 1)[0]
    truncated = truncated.rstrip(" ,.;:")
    return f"{truncated}\u2026"


def reading_time_minutes(text: str) -> int:
    """Estimate reading time in minutes at 200 WPM (minimum 1)."""
    words = len(text.split())
    return max(1, math.ceil(words / WORDS_PER_MINUTE))

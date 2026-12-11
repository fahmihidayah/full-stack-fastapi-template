import json
import math
import re
from typing import Any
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

    stack: list[dict[str, Any]] = [root]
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

    parts: list[str] = []
    stack: list[dict[str, Any] | str] = [root]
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


def build_excerpt(text: str, length: int = EXCERPT_LENGTH) -> str | None:
    """Build a word-boundary truncated excerpt with trailing ellipsis."""
    if not text:
        return None
    if len(text) <= length:
        return text
    truncated = text[:length]
    if " " in truncated:
        truncated = truncated.rsplit(" ", 1)[0]
    truncated = truncated.rstrip(" ,.;:")
    return f"{truncated}…"


def reading_time_minutes(text: str) -> int:
    """Estimate reading time in minutes at 200 WPM (minimum 1)."""
    words = len(text.split())
    return max(1, math.ceil(words / WORDS_PER_MINUTE))

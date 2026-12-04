import json

import pytest

from app.post.content import (
    MAX_CONTENT_LENGTH,
    build_excerpt,
    extract_text,
    reading_time_minutes,
    validate_content,
)


def _doc(*children: dict[str, object]) -> str:
    return json.dumps({"root": {"type": "root", "children": list(children)}})


def test_extract_text_headings_paragraphs_linebreak_inline_link_image() -> None:
    content = _doc(
        {
            "type": "heading",
            "tag": "h1",
            "children": [{"type": "text", "text": "Title"}],
        },
        {
            "type": "paragraph",
            "children": [
                {"type": "text", "text": "Hello "},
                {
                    "type": "link",
                    "url": "https://example.com",
                    "children": [{"type": "text", "text": "world"}],
                },
                {"type": "text", "text": "!"},
                {"type": "linebreak"},
                {"type": "text", "text": "Next   line."},
            ],
        },
        {
            "type": "image",
            "src": "/api/v1/media/123/file",
            "altText": "diagram",
        },
    )
    assert extract_text(content) == "Title Hello world! Next line."


def test_extract_text_empty_doc() -> None:
    assert extract_text(_doc()) == ""
    assert extract_text("not-json") == ""


def test_build_excerpt() -> None:
    assert build_excerpt("") is None
    assert build_excerpt("Short text.") == "Short text."

    # Word-boundary truncation + trailing punctuation strip
    text = ("word " * 39) + "ending, " + ("more " * 20)
    excerpt = build_excerpt(text.strip(), length=200)
    assert excerpt is not None
    assert excerpt.endswith("…")
    assert not excerpt[:-1].endswith((",", ".", ";", ":", " "))
    assert len(excerpt) <= 201

    # Single long word hard-cut
    long_word = "a" * 250
    hard = build_excerpt(long_word, length=200)
    assert hard == ("a" * 200) + "…"


def test_reading_time_minutes() -> None:
    assert reading_time_minutes("") == 1
    assert reading_time_minutes("one") == 1
    assert reading_time_minutes(" ".join(["word"] * 200)) == 1
    assert reading_time_minutes(" ".join(["word"] * 201)) == 2
    assert reading_time_minutes(" ".join(["word"] * 1000)) == 5


def test_validate_content_deep_tree_iterative(monkeypatch: pytest.MonkeyPatch) -> None:
    # 500-level deep tree built as string and handled iteratively
    prefix = '{"root":{"type":"root","children":[' + '{"type":"paragraph","children":[' * 500
    suffix = '{"type":"text","text":"leaf"}' + "]}" * 500 + "]}}"
    content = prefix + suffix
    assert validate_content(content) == content

    # RecursionError from json.loads is caught and surfaced as ValueError
    def _raise_recursion(_s: str) -> object:
        raise RecursionError("max depth")

    monkeypatch.setattr("app.post.content.json.loads", _raise_recursion)
    with pytest.raises(ValueError, match="valid JSON"):
        validate_content("{}")


def test_validate_content_oversized() -> None:
    oversized = "x" * (MAX_CONTENT_LENGTH + 1)
    with pytest.raises(ValueError, match="maximum length"):
        validate_content(oversized)


@pytest.mark.parametrize(
    "bad_url",
    [
        "javascript:alert(1)",
        "JAVASCRIPT:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "vbscript:msgbox(1)",
        "",
        "   ",
    ],
)
def test_validate_content_rejects_unsafe_urls(bad_url: str) -> None:
    link_doc = _doc(
        {
            "type": "paragraph",
            "children": [
                {
                    "type": "link",
                    "url": bad_url,
                    "children": [{"type": "text", "text": "click"}],
                }
            ],
        }
    )
    with pytest.raises(ValueError, match="invalid or unsafe URL"):
        validate_content(link_doc)

    image_doc = _doc({"type": "image", "src": bad_url, "altText": "img"})
    with pytest.raises(ValueError, match="invalid or unsafe URL"):
        validate_content(image_doc)


@pytest.mark.parametrize(
    "good_url",
    [
        "https://example.com/path",
        "http://example.com",
        "mailto:test@example.com",
        "tel:+1234567890",
        "/api/v1/media/123/file",
        "#section",
    ],
)
def test_validate_content_allows_safe_urls(good_url: str) -> None:
    content = _doc(
        {
            "type": "paragraph",
            "children": [
                {
                    "type": "link",
                    "url": good_url,
                    "children": [{"type": "text", "text": "ok"}],
                }
            ],
        }
    )
    assert validate_content(content) == content

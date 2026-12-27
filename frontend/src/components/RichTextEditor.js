import { forwardRef, useImperativeHandle, useRef, useEffect } from 'react';
import Quill from 'quill';
import 'quill/dist/quill.snow.css';

const TOOLBAR = [
  [{ header: [1, 2, 3, false] }],
  [{ font: [] }],
  [{ size: ['small', false, 'large', 'huge'] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ color: [] }, { background: [] }],
  [{ script: 'sub' }, { script: 'super' }],
  [{ list: 'ordered' }, { list: 'bullet' }],
  [{ indent: '-1' }, { indent: '+1' }],
  [{ align: [] }],
  ['blockquote', 'code-block'],
  ['link', 'image'],
  ['clean'],
];

// Full-featured rich text (HTML) editor backed by Quill — used for BulkMail email
// templates/campaigns/compose, where the body is actual HTML sent to recipients.
// Exposes insertText(text) via ref so a parent can insert merge-tag variables at the
// cursor (falls back to inserting at the end when the editor doesn't have focus/selection).
const RichTextEditor = forwardRef(({ value, onChange, placeholder, minHeight = 240 }, ref) => {
  const containerRef = useRef(null);
  const quillRef = useRef(null);
  const lastHtmlRef = useRef(value);

  useEffect(() => {
    const wrapper = containerRef.current;
    // Quill mounts onto this child (not `wrapper` itself) so cleanup can wipe the whole
    // thing — including the toolbar it inserts as a sibling — by clearing wrapper's
    // innerHTML. Needed because React 19 StrictMode mounts/cleans up/remounts every
    // component once in dev; without this, the old toolbar was never removed and a
    // second Quill instance (and toolbar) was created alongside it.
    const editorEl = wrapper.ownerDocument.createElement('div');
    wrapper.appendChild(editorEl);

    const quill = new Quill(editorEl, {
      theme: 'snow',
      placeholder,
      modules: { toolbar: TOOLBAR },
    });
    if (value) quill.clipboard.dangerouslyPasteHTML(value);
    quill.on('text-change', () => {
      const html = quill.root.innerHTML === '<p><br></p>' ? '' : quill.root.innerHTML;
      lastHtmlRef.current = html;
      onChange(html);
    });
    quillRef.current = quill;
    return () => {
      quillRef.current = null;
      wrapper.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const quill = quillRef.current;
    if (quill && value !== lastHtmlRef.current && !quill.hasFocus()) {
      quill.clipboard.dangerouslyPasteHTML(value || '');
      lastHtmlRef.current = value;
    }
  }, [value]);

  const insertText = (text) => {
    const quill = quillRef.current;
    if (!quill) return;
    const range = quill.getSelection(true);
    const index = range ? range.index : quill.getLength();
    quill.insertText(index, text, 'user');
    quill.setSelection(index + text.length, 0);
  };

  useImperativeHandle(ref, () => ({ insertText }));

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden', background: 'white' }}>
      <div ref={containerRef} style={{ minHeight }} />
    </div>
  );
});

export default RichTextEditor;

/*
 * Copyright (c) 2026 Hunan OpenValley Digital Industry Development Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { cpp } from '@codemirror/lang-cpp';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { search } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export type SourceFile = { path: string; content: string };
export type SourceSelection = { path: string; first: number; last: number };
type Definition = { path: string; name: string; line: number; body: boolean };

const cppLanguage = cpp();
const isC = (path: string) => /\.[ch]$/.test(path);

export function sourceDefinitions(files: SourceFile[]): Definition[] {
  return files.filter((file) => isC(file.path)).flatMap((file) => {
    const definitions: Definition[] = [];
    const document = EditorState.create({ doc: file.content }).doc;
    cppLanguage.language.parser.parse(document.toString()).iterate({
      enter(node) {
        if (node.name !== 'FunctionDeclarator') return;
        const name = node.node.getChild('Identifier');
        if (!name) return;
        let parent = node.node.parent;
        while (parent && /Declarator$/.test(parent.name)) parent = parent.parent;
        if (parent?.name !== 'FunctionDefinition' && parent?.name !== 'Declaration') return;
        definitions.push({ path: file.path, name: document.sliceString(name.from, name.to),
          line: document.lineAt(name.from).number, body: parent.name === 'FunctionDefinition' });
      },
    });
    return definitions;
  });
}

function functionMarks(view: EditorView): DecorationSet {
  const marks: { from: number; to: number }[] = [];
  syntaxTree(view.state).iterate({
    enter(node) {
      if (node.name !== 'FunctionDeclarator' && node.name !== 'CallExpression') return;
      const name = node.node.getChild('Identifier');
      if (name) marks.push(name);
    },
  });
  return Decoration.set(marks.map(({ from, to }) => Decoration.mark({ class: 'ct16-code-function' }).range(from, to)), true);
}

const cFunctions = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = functionMarks(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = functionMarks(update.view);
    }
  }
}, { decorations: (plugin) => plugin.decorations });

const editorTheme = EditorView.theme({
  '&': { height: '100%', background: '#1b2029', color: '#e2e8f0', fontSize: '13px' },
  '.cm-scroller': { fontFamily: 'ui-monospace, Consolas, monospace', lineHeight: '1.65' },
  '.cm-gutters': { backgroundColor: '#202632', color: '#a2adbd', border: 'none' },
  '.cm-content': { caretColor: '#eff6ff', padding: '8px 0' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#2a3545' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { background: '#345275' },
  '.cm-panels': { background: '#232b38', color: '#e2e8f0', borderColor: '#3d485a' },
  '.cm-textfield, .cm-button': { background: '#1b2029', color: '#e2e8f0', border: '1px solid #64748b' },
  '.ct16-code-function': { color: '#f0d387' },
}, { dark: true });

const highlight = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword], color: '#c7a6ff' },
  { tag: [tags.typeName, tags.standard(tags.typeName), tags.definition(tags.typeName)], color: '#69d4bd' },
  { tag: [tags.function(tags.variableName), tags.function(tags.definition(tags.variableName))], color: '#f0d387' },
  { tag: [tags.string, tags.character, tags.attributeValue], color: '#ecb591' },
  { tag: [tags.number, tags.bool, tags.null], color: '#aaca9b' },
  { tag: [tags.comment, tags.docComment], color: '#92b38b', fontStyle: 'italic' },
  { tag: [tags.propertyName, tags.attributeName, tags.name], color: '#add6ff' },
  { tag: [tags.meta, tags.heading, tags.link], color: '#9bb6ff' },
]));

function language(path: string): Extension {
  if (isC(path)) return [cppLanguage, cFunctions];
  if (path.endsWith('.json')) return json();
  return markdown();
}

type Props = {
  file: SourceFile;
  onView: (view: EditorView | null) => void;
  onChange: (content: string) => void;
  onSelection: (selection?: SourceSelection) => void;
  onDefinition: (name: string) => boolean;
};

export function ModelCodeEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const callbacks = useRef(props);
  const { path, content } = props.file;

  useEffect(() => { callbacks.current = props; });

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: callbacks.current.file.content,
        extensions: [basicSetup, editorTheme, highlight, language(path), search({ top: true }),
          EditorState.tabSize.of(4),
          EditorView.contentAttributes.of({ 'aria-label': `编辑 ${path}` }),
          EditorView.domEventHandlers({
            mousedown(event, editor) {
              if (!isC(path) || event.button !== 0 || (!event.ctrlKey && !event.metaKey)) return false;
              const position = editor.posAtCoords({ x: event.clientX, y: event.clientY });
              if (position == null) return false;
              const word = editor.state.wordAt(position);
              if (!word) return false;
              const name = editor.state.sliceDoc(word.from, word.to);
              return callbacks.current.onDefinition(name);
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) {
              const range = update.state.selection.main;
              callbacks.current.onSelection(range.empty ? undefined : {
                path, first: update.state.doc.lineAt(range.from).number,
                last: update.state.doc.lineAt(Math.max(range.from, range.to - 1)).number,
              });
            }
          }),
        ],
      }),
    });
    editor.current = view;
    callbacks.current.onSelection(undefined);
    callbacks.current.onView(view);
    return () => {
      editor.current = null;
      callbacks.current.onView(null);
      view.destroy();
    };
  }, [path]);

  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== content) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: content } });
    }
  }, [content]);

  return <div ref={host} className="h-full min-h-0 min-w-0" />;
}

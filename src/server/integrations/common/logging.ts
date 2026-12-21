import { styleText } from 'node:util';
import { Cause, Logger, References } from 'effect';
import { describeError } from '../runtime/errors';

type Style = Parameters<typeof styleText>[0];
type Level = 'info' | 'skip' | 'start' | 'complete' | 'warn' | 'error';

const LEVELS: Record<
  Level,
  { label: string; labelStyle: Style; source: Style; message: Style; count: Style }
> = {
  info: { label: '·', labelStyle: 'dim', source: 'dim', message: 'dim', count: [] },
  skip: { label: '–', labelStyle: 'dim', source: 'dim', message: 'dim', count: 'dim' },
  start: { label: '▸', labelStyle: 'blue', source: 'blue', message: 'blue', count: 'blue' },
  complete: { label: '✓', labelStyle: 'green', source: 'green', message: [], count: 'bold' },
  warn: {
    label: 'WARN',
    labelStyle: ['bold', 'yellow'],
    source: 'yellow',
    message: 'yellow',
    count: 'yellow',
  },
  error: {
    label: 'ERROR',
    labelStyle: ['bold', 'inverse', 'red'],
    source: 'red',
    message: ['bold', 'red'],
    count: ['bold', 'red'],
  },
};

const LABEL_WIDTH = 5;
const SOURCE_WIDTH = 18;
const DETAIL_INDENT = ' '.repeat('00:00:00 '.length + LABEL_WIDTH + 1);

const COUNT_PATTERN = /(?<![\w./:-])(\d+(?:[.,]\d+)*(?:ms|s|MB)?)(?![\w-]|[.,]\d)/;

const paint = (style: Style, text: string) => styleText(style, text, { stream: process.stderr });

const errorDetails = (error: Error): string[] => [
  ...(error.cause instanceof Error ? [`Caused by: ${describeError(error.cause)}`] : []),
  ...(error.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line) && !/node_modules|\(node:/.test(line))
    .map((line) => line.trim()),
];

function writeLog(level: Level, source: string, message: string, error?: unknown) {
  const { label, labelStyle, source: sourceStyle, message: messageStyle, count } = LEVELS[level];
  const text = error === undefined ? message : `${message}: ${describeError(error)}`;
  const line = [
    paint('dim', new Date().toTimeString().slice(0, 8)),
    paint(labelStyle, label) + ' '.repeat(LABEL_WIDTH - label.length),
    paint(sourceStyle, source.padEnd(SOURCE_WIDTH)),
    text
      .replaceAll('\n', `\n${DETAIL_INDENT}`)
      .split(COUNT_PATTERN)
      .map((part, index) => paint(index % 2 === 1 ? count : messageStyle, part))
      .join(''),
  ].join(' ');
  const details = level === 'error' && error instanceof Error ? errorDetails(error) : [];
  console.warn([line, ...details.map((detail) => DETAIL_INDENT + paint('dim', detail))].join('\n'));
}

/**
 * Creates a logger whose lines carry an `integration:process` source.
 * Logs go to stderr so CLI JSON output stays clean on stdout.
 */
export function createIntegrationLogger(integration: string, process: string) {
  const source = `${integration}:${process}`;
  return {
    /** Routine progress, such as one line per item */
    info: (message: string) => writeLog('info', source, message),
    /** A process that had nothing to do */
    skip: (message: string) => writeLog('skip', source, message),
    /** The start of a process */
    start: (message: string) => writeLog('start', source, message),
    /** The successful outcome of a process */
    complete: (message: string) => writeLog('complete', source, message),
    /** A problem the process recovered from or worked around */
    warn: (message: string, error?: unknown) => writeLog('warn', source, message, error),
    /** A failure */
    error: (message: string, error?: unknown) => writeLog('error', source, message, error),
  };
}

export const effectLogger = Logger.make<unknown, void>(({ cause, fiber, logLevel, message }) => {
  const [text, error] = Array.isArray(message) ? message : [message];
  writeLog(
    logLevel === 'Error' || logLevel === 'Fatal' ? 'error' : logLevel === 'Warn' ? 'warn' : 'info',
    Object.values(fiber.getRef(References.CurrentLogAnnotations)).join(':'),
    String(text),
    error ?? (cause.reasons.length > 0 ? Cause.squash(cause) : undefined)
  );
});

import process from 'node:process';

// Register Ctrl-C cleanup that exits with the conventional "user backed out"
// code; returns an unregister for normal completion paths.
export function exitOnInterrupt(cleanup: () => void): () => void {
  const onInterrupt = () => {
    cleanup();
    process.exit(130);
  };
  process.once('SIGINT', onInterrupt);
  return () => process.removeListener('SIGINT', onInterrupt);
}

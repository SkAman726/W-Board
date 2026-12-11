import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface LoadingScreenProps {
  visible: boolean;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ visible }) => {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="app-loading-screen"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.4, ease: 'easeOut' } }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-th-bg text-th-fg select-none"
        >
          {/* Centered Still Brand Logo with Rounded Edges */}
          <div className="flex flex-col items-center">
            <div className="relative flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden bg-th-surface border border-th-border shadow-xl th-card">
              <img
                src="/logo.png"
                alt="W Board Logo"
                className="w-16 h-16 object-cover rounded-2xl"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.fallbackApplied) {
                    img.dataset.fallbackApplied = '1';
                    img.src = '/logo.svg';
                  }
                }}
              />
            </div>

            <div className="mt-5 text-center">
              <h1 className="text-lg font-semibold tracking-tight text-th-fg">
                W Board
              </h1>
              <p className="mt-1 text-xs text-th-muted">
                Preparing your canvas...
              </p>
            </div>

            {/* Sleek indeterminate loading track */}
            <div className="mt-5 w-44 h-1 rounded-full bg-th-border overflow-hidden relative">
              <motion.div
                className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-th-accent"
                initial={{ x: '-100%' }}
                animate={{ x: '220%' }}
                transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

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
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F4F5F7] dark:bg-[#14171D] select-none"
        >
          {/* Centered Still Brand Logo with Rounded Edges */}
          <div className="flex flex-col items-center">
            <div className="relative flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden bg-white/90 dark:bg-[#1B202A] border border-slate-200/80 dark:border-[#2A3242] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_20px_56px_rgba(0,0,0,0.55)]">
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
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                W Board
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Preparing your canvas...
              </p>
            </div>

            {/* Sleek indeterminate loading track */}
            <div className="mt-5 w-44 h-1 rounded-full bg-slate-200 dark:bg-[#252C3A] overflow-hidden relative">
              <motion.div
                className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-emerald-400 via-teal-500 to-cyan-400"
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

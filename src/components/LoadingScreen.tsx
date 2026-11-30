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
          exit={{ opacity: 0, transition: { duration: 0.35, ease: 'easeOut' } }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F4F5F7] dark:bg-[#14171D] select-none"
        >
          {/* Centered Brand Logo (replace /public/logo.svg with your custom logo anytime) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center"
          >
            <div className="relative flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden bg-white/90 dark:bg-[#1B202A] border border-slate-200/80 dark:border-[#2A3242] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_20px_56px_rgba(0,0,0,0.55)]">
              <motion.img
                src="/logo.png"
                alt="W Board Logo"
                className="w-16 h-16 object-cover rounded-2xl"
                animate={{ rotate: 360 }}
                transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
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
                className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-sky-400 via-blue-500 to-cyan-400"
                initial={{ x: '-100%' }}
                animate={{ x: '220%' }}
                transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

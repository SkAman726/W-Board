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
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F5F0E6] dark:bg-[#141918] select-none"
        >
          {/* Centered Still Brand Logo with Rounded Edges */}
          <div className="flex flex-col items-center">
            <div className="relative flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2C3A35] shadow-[0_18px_48px_rgba(20,25,24,0.14)] dark:shadow-[0_20px_56px_rgba(0,0,0,0.55)]">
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
              <h1 className="text-lg font-semibold tracking-tight text-[#1A2420] dark:text-[#F5F0E6]">
                W Board
              </h1>
              <p className="mt-1 text-xs text-[#647168] dark:text-[#8E9B92]">
                Preparing your canvas...
              </p>
            </div>

            {/* Sleek indeterminate loading track */}
            <div className="mt-5 w-44 h-1 rounded-full bg-[#DFD7C5] dark:bg-[#24302C] overflow-hidden relative">
              <motion.div
                className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#7F8C6A] via-[#C8B48A] to-[#7F8C6A]"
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

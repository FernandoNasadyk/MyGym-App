import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppShellProvider } from '../components/app-shell';
import { ThemeProvider, useAppTheme } from '../components/theme-provider';

function ThemedStack() {
  const { colors, isDark } = useAppTheme();

  return (
    <AppShellProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </AppShellProvider>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ThemedStack />
    </ThemeProvider>
  );
}

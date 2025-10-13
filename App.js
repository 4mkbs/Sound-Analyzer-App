import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import Recorder from './component/Audio';
import Analyzer from './component/Analyzer';

export default function App() {
  const [screen, setScreen] = useState('home'); // 'home' | 'recorder' | 'analyzer'

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sound Analyzer App</Text>

      {screen === 'home' && (
        <View style={styles.menu}>
          <TouchableOpacity style={[styles.menuBtn, styles.menuPrimary]} onPress={() => setScreen('recorder')}>
            <Text style={styles.menuBtnText}>Recorder: Record / Play / Download</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.menuBtn, styles.menuSecondary]} onPress={() => setScreen('analyzer')}>
            <Text style={styles.menuBtnText}>Realtime Analyzer: LAF / LAeq / Spectrum</Text>
          </TouchableOpacity>
        </View>
      )}

      {screen === 'recorder' && (
        <View style={styles.screenWrap}>
          <Recorder />
          <TouchableOpacity style={styles.backBtn} onPress={() => setScreen('home')}>
            <Text style={styles.backBtnText}>⬅ Back</Text>
          </TouchableOpacity>
        </View>
      )}

      {screen === 'analyzer' && (
        <View style={styles.screenWrap}>
          <Analyzer onBack={() => setScreen('home')} />
        </View>
      )}

      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0f0f23', // Deep dark blue background
    background: 'linear-gradient(135deg, #0f0f23 0%, #1a1a3e 50%, #2d1b69 100%)',
    paddingTop: 50,
    minHeight: '100vh',
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 20,
    textAlign: 'center',
    textShadowColor: 'rgba(255, 107, 157, 0.5)',
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 4,
  },
  menu: {
    width: '90%',
    maxWidth: 640,
    gap: 16,
  },
  menuBtn: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  menuPrimary: {
    backgroundColor: '#3498db',
  },
  menuSecondary: {
    backgroundColor: '#9b59b6',
  },
  menuBtnText: {
    color: '#fff',
    fontWeight: '800',
    textAlign: 'center',
  },
  screenWrap: {
    width: '94%',
    maxWidth: 900,
  },
  backBtn: {
    marginTop: 10,
    alignSelf: 'center',
    backgroundColor: '#2c3e50',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backBtnText: {
    color: '#fff',
    fontWeight: '700',
  },
});

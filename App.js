import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import MyAudio from './component/Audio';

export default function App() {
  return (
    <View style={styles.container}>
      <h1>My Audio</h1>
      <MyAudio />
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

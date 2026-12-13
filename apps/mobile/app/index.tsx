import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

export default function MobileHomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.badge}>ACADEMIC SIMULATION ONLY</Text>
      <Text style={styles.title}>Smart Ambulance Mobile</Text>
      <Text style={styles.subtitle}>
        Single mobile application supporting Patient SOS and Ambulance Crew workflows.
      </Text>
      <Link href="/login" style={styles.button}>
        <Text style={styles.buttonText}>Sign In</Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#f8fafc' },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef3c7',
    color: '#78350f',
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 12,
  },
  title: { fontSize: 24, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  subtitle: { fontSize: 14, color: '#475569', marginBottom: 24 },
  button: {
    backgroundColor: '#0f172a',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 8,
    textAlign: 'center',
  },
  buttonText: { color: '#ffffff', fontWeight: '600', fontSize: 16 },
});


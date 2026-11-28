import { Pressable, StyleSheet, Text, View } from 'react-native';

interface EmailTypoHintProps {
  /** The corrected address; nothing renders while null. */
  suggestion: string | null;
  onAccept: () => void;
  /** Shown once submit has been held: how to go ahead with the address as typed. */
  heldText?: string | null;
}

/** "Did you mean …?" under an email field — see useEmailTypoCheck. */
export function EmailTypoHint({ suggestion, onAccept, heldText }: EmailTypoHintProps) {
  if (!suggestion) return null;
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <Text style={styles.text}>
          Úgy érted: <Text style={styles.address}>{suggestion}</Text>?
        </Text>
        <Pressable onPress={onAccept} hitSlop={8}>
          <Text style={styles.action}>Javítsd</Text>
        </Pressable>
      </View>
      {heldText ? <Text style={styles.held}>{heldText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: {
    flexShrink: 1,
    fontSize: 13,
    color: '#666',
  },
  address: {
    fontWeight: '600',
    color: '#333',
  },
  action: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4A90D9',
  },
  held: {
    fontSize: 13,
    color: '#666',
  },
});

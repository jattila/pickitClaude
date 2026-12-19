import { StyleSheet, Switch, Text, View } from 'react-native';

interface CategorySwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
}

/** Above the list: grouped by category, or one block in the person's own order. */
export function CategorySwitch({ value, onValueChange }: CategorySwitchProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>Kategóriák</Text>
      <Switch value={value} onValueChange={onValueChange} accessibilityLabel="Kategóriák" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingLeft: 20,
    paddingRight: 12,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  label: {
    fontSize: 14,
    color: '#444',
  },
});

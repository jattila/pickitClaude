import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useHeaderHeight } from '@react-navigation/elements';
import { keyboardAvoidingBehavior, keyboardVerticalOffset } from '../src/utils/keyboardAvoiding';
import { useAndroidKeyboardPadding } from '../src/hooks/useKeyboardInset';
import { useRouter } from 'expo-router';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
} from '@react-native-firebase/auth';
import { auth } from '../src/services/firebase';
import { useNetworkStatus } from '../src/hooks/useNetworkStatus';
import { useHasLocalData } from '../src/hooks/useHasLocalData';
import { PasswordInput } from '../src/components/PasswordInput';
import { EmailTypoHint } from '../src/components/EmailTypoHint';
import { useEmailTypoCheck } from '../src/hooks/useEmailTypoCheck';

export default function SignUpScreen() {
  const router = useRouter();
  const keyboardPadding = useAndroidKeyboardPadding();
  // iOS lifts the form by the keyboard's height measured from the top of the
  // screen, so the header has to be added back or the bottom row stays covered.
  const headerHeight = useHeaderHeight();
  const { isConnected } = useNetworkStatus();
  const hasGuestList = useHasLocalData();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typo = useEmailTypoCheck(email, setEmail);

  const submit = async () => {
    setError(null);
    if (!name.trim() || !email.trim() || password.length < 6) {
      setError('Adj meg egy nevet, egy email címet és legalább 6 karakteres jelszót.');
      return;
    }
    // A mistyped domain is accepted by Firebase, and the verification mail
    // then never arrives. Cheaper to ask now than to find out days later.
    if (typo.holdSubmit()) return;
    setSubmitting(true);
    try {
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(credential.user, { displayName: name.trim() });
      await sendEmailVerification(credential.user);
      // Nothing is written to Firestore here on purpose — the profile and the
      // guest-data migration both need a verified email now, so they run from
      // provisionVerifiedAccount once the link is clicked. The gate screen
      // takes over from here.
      router.replace('/');
    } catch (e: any) {
      if (e?.code === 'auth/email-already-in-use') {
        setError('Ezzel az email címmel már van fiók. Próbálj bejelentkezni helyette.');
      } else if (e?.code === 'auth/invalid-email') {
        setError('Érvénytelen email cím.');
      } else {
        setError('Nem sikerült a regisztráció.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={keyboardAvoidingBehavior}
      keyboardVerticalOffset={keyboardVerticalOffset(headerHeight)}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 24 + keyboardPadding }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Regisztráció</Text>
        {/* Only shown to someone who actually has a list to lose. It also names
            the condition — the move happens at verification, not here — because
            the app is about to replace itself with the verification screen, and
            an unexplained promise made one screen too early is what makes that
            look like the list went missing. */}
        {hasGuestList ? (
          <Text style={styles.subtitle}>
            A most meglévő bevásárlólistád az e-mail megerősítése után felkerül a felhőbe.
            Onnantól bármelyik telefonon eléred, ha bejelentkezel.
          </Text>
        ) : null}

        {/* Labelled for autofill. Untagged, Android had to guess which field
            was the account identifier and settled on this one, the first text
            input — which is why the sign-in screen kept offering a name where
            an email address belonged. */}
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Neved"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          style={styles.input}
        />
        <TextInput
          value={email}
          onChangeText={typo.onChangeText}
          onBlur={typo.onBlur}
          placeholder="Email cím"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          style={styles.input}
        />
        <EmailTypoHint
          suggestion={typo.hint}
          onAccept={typo.accept}
          heldText={typo.held ? 'Ha így jó, nyomd meg még egyszer a Regisztráció gombot.' : null}
        />
        <PasswordInput
          value={password}
          onChangeText={setPassword}
          placeholder="Jelszó (min. 6 karakter)"
          newPassword
          onSubmitEditing={submit}
        />

        {!isConnected ? (
          <Text style={styles.error}>Nincs internetkapcsolat — a regisztrációhoz kapcsolat kell.</Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable style={styles.button} onPress={submit} disabled={submitting || !isConnected}>
          <Text style={styles.buttonLabel}>{submitting ? 'Regisztráció…' : 'Regisztráció'}</Text>
        </Pressable>

        <Pressable onPress={() => router.replace('/sign-in')}>
          <Text style={styles.link}>Már van fiókom, bejelentkezem</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'white',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  error: {
    color: '#D9534F',
    fontSize: 13,
  },
  button: {
    backgroundColor: '#4A90D9',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonLabel: {
    color: 'white',
    fontWeight: '600',
    fontSize: 15,
  },
  link: {
    color: '#4A90D9',
    textAlign: 'center',
    marginTop: 16,
  },
});

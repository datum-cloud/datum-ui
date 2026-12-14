import type { Meta, StoryObj } from '@storybook/react-native'
import {
  PatchBlissful,
  PatchBookish,
  PatchCelebratory,
  PatchCurious,
  PatchEncouraging,
  PatchError,
  PatchExplanatory,
  PatchExploratory,
  PatchHelpful,
  PatchHowdy,
  PatchLaughing,
  PatchLoaderBlissful,
  PatchLoaderCurious,
  PatchLoaderSleeping,
  PatchMagic,
  PatchOnFire,
  PatchSleeping,
  PatchSporty,
  PatchSuper,
  PatchSurprised,
  PatchWaving,
  PatchWorried,
} from '@datum-cloud/datum-ui-native'
import { ScrollView, Text, View } from 'react-native'

const POSES = [
  ['Blissful', PatchBlissful],
  ['Bookish', PatchBookish],
  ['Celebratory', PatchCelebratory],
  ['Curious', PatchCurious],
  ['Encouraging', PatchEncouraging],
  ['Error', PatchError],
  ['Explanatory', PatchExplanatory],
  ['Exploratory', PatchExploratory],
  ['Helpful', PatchHelpful],
  ['Howdy', PatchHowdy],
  ['Laughing', PatchLaughing],
  ['Magic', PatchMagic],
  ['OnFire', PatchOnFire],
  ['Sleeping', PatchSleeping],
  ['Sporty', PatchSporty],
  ['Super', PatchSuper],
  ['Surprised', PatchSurprised],
  ['Waving', PatchWaving],
  ['Worried', PatchWorried],
] as const

const LOADERS = [
  ['Blissful', PatchLoaderBlissful],
  ['Curious', PatchLoaderCurious],
  ['Sleeping', PatchLoaderSleeping],
] as const

const meta = {
  title: 'Components/Patch',
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

/** Every pose with its export name. */
export const Gallery: Story = {
  render: () => (
    <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24, padding: 16 }}>
      {POSES.map(([name, Pose]) => (
        <View key={name} style={{ alignItems: 'center', gap: 8, width: 104 }}>
          <Pose size={96} />
          <Text style={{ fontSize: 11 }}>{`Patch${name}`}</Text>
        </View>
      ))}
    </ScrollView>
  ),
}

/** The three loaders. */
export const Loaders: Story = {
  render: () => (
    <ScrollView contentContainerStyle={{ gap: 32, padding: 16 }}>
      {LOADERS.map(([name, Loader]) => (
        <View key={name} style={{ alignItems: 'center', gap: 12 }}>
          <Loader size={96} />
          <Text style={{ fontSize: 11 }}>{`PatchLoader${name}`}</Text>
        </View>
      ))}
    </ScrollView>
  ),
}

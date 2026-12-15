import type { Meta, StoryObj } from 'storybook-react-rsbuild'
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
} from '@datum-cloud/datum-ui/patch'
import { MotionConfig } from 'motion/react'
import blissfulUrl from '../../../../packages/assistant-core/assets/patch/loaders/datum-loader-blissful.svg?url'
import curiousUrl from '../../../../packages/assistant-core/assets/patch/loaders/datum-loader-curious.svg?url'
import sleepingUrl from '../../../../packages/assistant-core/assets/patch/loaders/datum-loader-sleeping.svg?url'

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

const SIZES = [
  ['h-16', 'h-16 w-auto'],
  ['h-12', 'h-12 w-auto'],
  ['h-7', 'h-7 w-auto'],
  ['h-4', 'h-4 w-auto'],
] as const

const LOADERS = [
  ['Blissful', PatchLoaderBlissful, blissfulUrl],
  ['Curious', PatchLoaderCurious, curiousUrl],
  ['Sleeping', PatchLoaderSleeping, sleepingUrl],
] as const

const meta: Meta = {
  title: 'Features/Patch',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Patch is the Datum assistant character. Each pose is its own named export from '
          + '`@datum-cloud/datum-ui/patch`, so a host that imports one pose bundles one pose. '
          + 'Three animated loaders (`PatchLoaderBlissful`, `PatchLoaderCurious`, `PatchLoaderSleeping`) '
          + 'fall back to a still rest frame under reduced motion. '
          + 'Use the theme toolbar to check light and dark.',
      },
    },
  },
}

export default meta

type Story = StoryObj

/** Every pose with its export name. */
export const Gallery: Story = {
  render: () => (
    <ul className="grid list-none grid-cols-2 gap-6 p-0 sm:grid-cols-3 lg:grid-cols-5">
      {POSES.map(([name, Pose]) => (
        <li key={name} className="flex flex-col items-center gap-2">
          <Pose className="h-28 w-auto" />
          <code className="text-xs">{`Patch${name}`}</code>
        </li>
      ))}
    </ul>
  ),
}

/** Each pose at 64, 48, 28 and 16px height. */
export const Sizes: Story = {
  render: () => (
    <table className="border-collapse text-sm">
      <thead>
        <tr>
          <th className="p-2 text-left font-medium">Pose</th>
          {SIZES.map(([label]) => (
            <th key={label} className="p-2 text-left font-medium">{label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {POSES.map(([name, Pose]) => (
          <tr key={name}>
            <th scope="row" className="p-2 text-left font-normal"><code>{name}</code></th>
            {SIZES.map(([label, className]) => (
              <td key={label} className="p-2"><Pose className={className} /></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}

function LoaderGrid() {
  return (
    <div className="flex flex-wrap gap-10">
      {LOADERS.map(([name, Loader]) => (
        <figure key={name} className="m-0 flex flex-col items-center gap-3">
          <Loader className="h-24 w-auto" />
          <figcaption className="text-xs">
            <code>{`PatchLoader${name}`}</code>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

/** The three loaders. */
export const Loaders: Story = {
  render: () => <LoaderGrid />,
}

/** `MotionConfig reducedMotion="always"` forces the still rest frame. */
export const LoaderReducedMotion: Story = {
  render: () => (
    <MotionConfig reducedMotion="always">
      <LoaderGrid />
    </MotionConfig>
  ),
}

/**
 * Each loader beside the delivered SVG, loaded as `<img src>` so its embedded
 * CSS animates in isolation. Use it to check pivots and timing by eye.
 */
export const SourceComparison: Story = {
  render: () => (
    <table className="border-collapse text-sm">
      <thead>
        <tr>
          <th className="p-2 text-left font-medium">Loader</th>
          <th className="p-2 text-left font-medium">Component</th>
          <th className="p-2 text-left font-medium">Source SVG</th>
        </tr>
      </thead>
      <tbody>
        {LOADERS.map(([name, Loader, url]) => (
          <tr key={name}>
            <th scope="row" className="p-2 text-left font-normal"><code>{name}</code></th>
            <td className="p-2"><Loader className="h-24 w-auto" /></td>
            <td className="p-2"><img src={url} alt={`${name} source`} className="h-24 w-auto" /></td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
}

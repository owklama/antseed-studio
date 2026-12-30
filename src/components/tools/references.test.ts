import { describe, expect, it } from 'vitest'
import { pickProblem, sortPicked } from './references'

const image = { type: 'image/png' }
const text = { type: 'text/plain' }

describe('sortPicked', () => {
  it('takes every image while there is room', () => {
    expect(sortPicked([image, image], 0, 4)).toEqual({ accept: [0, 1], notImages: 0, overLimit: 0 })
  })

  it('stops at the limit, counting the pictures already there', () => {
    expect(sortPicked([image, image, image], 2, 4)).toEqual({ accept: [0, 1], notImages: 0, overLimit: 1 })
    expect(sortPicked([image], 4, 4)).toEqual({ accept: [], notImages: 0, overLimit: 1 })
  })

  it('leaves out files that are not images without spending room on them', () => {
    expect(sortPicked([text, image, text, image], 3, 4)).toEqual({ accept: [1], notImages: 2, overLimit: 1 })
  })

  it('takes nothing from an empty pick', () => {
    expect(sortPicked([], 0, 4)).toEqual({ accept: [], notImages: 0, overLimit: 0 })
  })
})

describe('pickProblem', () => {
  it('says nothing when every file was taken', () => {
    expect(pickProblem({ accept: [0], notImages: 0, overLimit: 0 }, 4)).toBeNull()
  })

  it('names a file that is not an image and what to choose', () => {
    expect(pickProblem({ accept: [], notImages: 1, overLimit: 0 }, 4)).toBe(
      'That file is not an image. Choose a JPG, PNG or WebP.',
    )
    expect(pickProblem({ accept: [0], notImages: 3, overLimit: 0 }, 4)).toBe(
      '3 files are not images and were left out. Choose JPG, PNG or WebP.',
    )
  })

  it('says how many images did not fit', () => {
    expect(pickProblem({ accept: [0], notImages: 0, overLimit: 1 }, 4)).toBe(
      'An edit takes up to 4 images, so 1 image was left out.',
    )
    expect(pickProblem({ accept: [0], notImages: 0, overLimit: 2 }, 4)).toBe(
      'An edit takes up to 4 images, so 2 images were left out.',
    )
    expect(pickProblem({ accept: [0], notImages: 0, overLimit: 2 }, 1)).toBe(
      'This takes one image, so 2 images were left out.',
    )
  })

  it('says both when both happened', () => {
    expect(pickProblem({ accept: [], notImages: 1, overLimit: 1 }, 4)).toBe(
      'That file is not an image. Choose a JPG, PNG or WebP. An edit takes up to 4 images, so 1 image was left out.',
    )
  })
})

import 'dotenv/config'
import { or } from '@prisma/orm-postgres/orm-client'
import postgres from '@prisma/orm-postgres/runtime'
import { contractFromJson } from '@prisma/orm-postgres/static'
import { App } from '@tinyhttp/app'
import graphql from 'graphql'
import { createHandler } from 'graphql-http/lib/use/http'
import contractJson from './prisma/contract.json' with { type: 'json' }

const db = postgres({ contract: contractFromJson(contractJson), url: process.env.DATABASE_URL })
const { User, Post } = db.orm.public
const app = new App()

const schema = graphql.buildSchema(`

type Post {
    id: ID!
    authorId: ID!
    author: User
    content: String
    published: Boolean!
    title: String!
  }

  type User {
    id: ID!
    email: String!
    name: String
    post: [Post]!
  }

  type Query {
    post(id: ID!): Post
    feed: [Post]!
    filterPosts(query: String): [Post]!
  }

  type Mutation {
    addUser(email: String!, name: String!): User
    addPost(authorEmail: String!, title: String!, content: String): Post
    publishPost(id: ID!): Post
    deletePost(id: ID!): Post
  }
`)

const rootValue = {
  post: handleGetPostById,
  feed: handleGetFeed,
  filterPosts: handleGetFilterPosts,
  addUser: handleAddUser,
  addPost: handleAddPost,
  publishPost: handlePublishPostById,
  deletePost: handleDeletePostById
}

app.use(
  '/graphql',
  createHandler({
    schema,
    rootValue
  })
)

async function handleAddUser(params) {
  const { email, name } = params
  const result = await User.create({
    email,
    name
  })
  return result
}

async function handleAddPost(params) {
  const { title, content, authorEmail } = params
  const result = await Post.create({
    title,
    content,
    published: false,
    author: (author) => author.connect({ email: authorEmail })
  })
  return result
}

async function handlePublishPostById(params) {
  const { id } = params
  const post = await Post.where({ id: Number(id) }).update({ published: true })
  return post
}

async function handleDeletePostById(params) {
  const { id } = params
  const post = await Post.where({ id: Number(id) }).delete()
  return post
}

async function handleGetPostById(params) {
  const { id } = params
  const post = await Post.where({ id: Number(id) }).first()
  return post
}

async function handleGetFeed() {
  const posts = await Post.where({ published: true }).include('author').all()
  return posts
}

async function handleGetFilterPosts(params) {
  const { query = '' } = params
  const pattern = `%${query}%`
  const posts = await Post.where((post) => or(post.title.like(pattern), post.content.like(pattern)))
    .include('author')
    .all()
  return posts
}

app.listen(3000, () => console.log('Server ready at: http://localhost:3000'))

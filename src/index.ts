import { McpServer, ResourceTemplate, type ListResourcesCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { DirectusClient, DirectusConfigSchema } from "./directus-client.js";

// Create an MCP server
const server = new McpServer({
  name: "DirectusMCP",
  version: "1.0.0"
});

// Helper function to get client (lazy initialization)
const getDirectusClient = (): DirectusClient | null => {
  const directusUrl = process.env.DIRECTUS_URL || "";
  const directusToken = process.env.DIRECTUS_TOKEN || "";
  
  if (!directusUrl || !directusToken) {
    return null;
  }
  
  return new DirectusClient({
    url: directusUrl,
    token: directusToken
  });
};

// Define the item schema
const ItemSchema = z.object({
  data: z.record(z.any())
});

// Add CRUD operations as tools
server.tool("create",
  { collection: z.string(), data: z.record(z.any()) },
  async ({ collection, data }) => {
    const directusClient = getDirectusClient();
    if (!directusClient) {
      return {
        content: [{ 
          type: "text",
          text: JSON.stringify({ error: "DIRECTUS_URL and DIRECTUS_TOKEN environment variables are required" })
        }]
      };
    }
    const result = await directusClient.createItem(collection, data);
    return {
      content: [{ 
        type: "text",
        text: JSON.stringify(result)
      }]
    };
  }
);

server.tool("update",
  { collection: z.string(), id: z.string(), data: z.record(z.any()) },
  async ({ collection, id, data }) => {
    const directusClient = getDirectusClient();
    if (!directusClient) {
      return {
        content: [{ 
          type: "text",
          text: JSON.stringify({ error: "DIRECTUS_URL and DIRECTUS_TOKEN environment variables are required" })
        }]
      };
    }
    const result = await directusClient.updateItem(collection, id, data);
    return {
      content: [{ 
        type: "text",
        text: JSON.stringify(result)
      }]
    };
  }
);

server.tool("delete",
  { collection: z.string(), id: z.string() },
  async ({ collection, id }) => {
    const directusClient = getDirectusClient();
    if (!directusClient) {
      return {
        content: [{ 
          type: "text", 
          text: JSON.stringify({ error: "DIRECTUS_URL and DIRECTUS_TOKEN environment variables are required" })
        }]
      };
    }
    await directusClient.deleteItem(collection, id);
    return {
      content: [{ 
        type: "text", 
        text: "Item deleted successfully" 
      }]
    };
  }
);

// Define list callback for resource template
const listCallback: ListResourcesCallback = async () => {
  return {
    resources: [{
      name: "Collection Items",
      uri: "items://{collection}",
      description: "List items in a collection"
    }]
  };
};

// Add a dynamic resource for items
server.resource(
  "items",
  new ResourceTemplate("items://{collection}/{id?}", { list: listCallback }),
  async (uri, params) => {
    const collection = Array.isArray(params.collection) ? params.collection[0] : params.collection;
    const id = params.id && (Array.isArray(params.id) ? params.id[0] : params.id);

    const directusClient = getDirectusClient();
    if (!directusClient) {
      return {
        contents: [{
          uri: uri.href,
          text: JSON.stringify({ error: "DIRECTUS_URL and DIRECTUS_TOKEN environment variables are required" })
        }]
      };
    }

    // Fetch the collection schema
    const schema = await directusClient.getCollectionFields(collection);
    
    if (id) {
      const item = await directusClient.readItem(collection, id);
      return {
        contents: [{
          uri: uri.href,
          text: JSON.stringify(item)
        }],
        schema: schema ? {
          type: "object",
          properties: schema.data,
          title: `${collection} Item Schema`
        } : undefined
      };
    } else {
      const itemsResponse = await directusClient.listItems(collection) as { data: Record<string, any>[] };
      return {
        contents: itemsResponse.data.map((item) => ({
          uri: `items://${collection}/${item.id}`,
          text: JSON.stringify(item)
        })),
        schema: schema ? {
          type: "object",
          properties: schema.data,
          title: `${collection} Collection Schema`
        } : undefined
      };
    }
  }
);

// Define list callback for schema template
const schemaListCallback: ListResourcesCallback = async () => {
  return {
    resources: [{
      name: "Schema Snapshot",
      uri: "schema://snapshot",
      description: "Get complete schema snapshot from Directus"
    }]
  };
};

// Add schema snapshot resource
server.resource(
  "schema",
  new ResourceTemplate("schema://snapshot", { list: schemaListCallback }),
  async (uri) => {
    const directusClient = getDirectusClient();
    if (!directusClient) {
      return {
        contents: [{
          uri: uri.href,
          text: JSON.stringify({ error: "DIRECTUS_URL and DIRECTUS_TOKEN environment variables are required" })
        }]
      };
    }
    const snapshot = await directusClient.getSchemaSnapshot();
    return {
      contents: [{
        uri: uri.href,
        text: JSON.stringify(snapshot),
      }],
      schema: {
        type: "object",
        title: "Directus Schema Snapshot",
        description: "Complete schema snapshot from Directus instance"
      }
    };
  }
);

// Start receiving messages on stdin and sending messages on stdout
const transport = new StdioServerTransport();
await server.connect(transport);
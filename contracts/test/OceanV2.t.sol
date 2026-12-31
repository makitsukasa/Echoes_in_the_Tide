// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {OceanV2} from "../src/OceanV2.sol";
import {BottleV2} from "../src/BottleV2.sol";

contract ClaimReceiver is IERC721Receiver {
    OceanV2 immutable ocean;
    bool public secondClaimRejected;

    constructor(OceanV2 ocean_) { ocean = ocean_; }
    function take(uint256 id) external { ocean.claim(id); }
    function onERC721Received(address, address, uint256 id, bytes calldata) external returns (bytes4) {
        try ocean.claim(id) { revert("unexpected second claim"); }
        catch { secondClaimRejected = true; }
        return IERC721Receiver.onERC721Received.selector;
    }
}

// Local-chain integration helper only. Batches avoid hundreds of RPC round
// trips while exercising the same public mint/claim and ERC721 transfer paths.
contract LocalBatchActor is IERC721Receiver {
    OceanV2 immutable ocean;
    constructor(OceanV2 ocean_) { ocean = ocean_; }
    function mintMany(uint256 count, string calldata uri) external {
        for (uint256 i; i < count; ++i) ocean.mintAndAssign(uri);
    }
    function claimMany(uint256 start, uint256 count) external {
        for (uint256 i; i < count; ++i) ocean.claim(start + i);
    }
    function forward(uint256 id, address to) external {
        ocean.bottle().transferFrom(address(this), to, id);
    }
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }
}

contract OceanV2Test is Test {
    OceanV2 private ocean;
    BottleV2 private bottle;
    address private alice = makeAddr("alice");
    address private bob = makeAddr("bob");
    address private carol = makeAddr("carol");

    function setUp() public {
        ocean = new OceanV2();
        bottle = ocean.bottle();
    }

    function mint(address sender, string memory uri) private returns (uint256 id) {
        id = bottle.nextTokenId();
        vm.prank(sender);
        ocean.mintAndAssign(uri);
    }

    function testCreationAndClaimPreserveHistoryAndOwnership() public {
        uint256 id = mint(alice, "data:application/json;base64,eyJkZXNjcmlwdGlvbiI6InRlc3QifQ==");
        assertEq(id, 0);
        assertEq(bottle.ownerOf(id), address(ocean));
        assertEq(bottle.ocean(), address(ocean));
        assertEq(ocean.creatorOf(id), alice);
        assertEq(ocean.claimedAt(id), 0);
        assertEq(ocean.eligibleDriftingCount(alice), 0);
        assertEq(ocean.eligibleDriftingCount(bob), 1);
        vm.warp(1_700_000_000);
        vm.prank(bob);
        ocean.claim(id);
        assertEq(bottle.ownerOf(id), bob);
        assertEq(bottle.balanceOf(address(ocean)), 0);
        assertEq(ocean.creatorOf(id), alice);
        assertEq(ocean.claimedAt(id), block.timestamp);
        assertEq(ocean.driftingByCreator(alice), 0);
        (OceanV2.BottleInfo[] memory items, uint256 total, uint256 cursor) = ocean.ownedPage(bob, 0, 50);
        assertEq(total, 1);
        assertEq(cursor, 1);
        assertEq(items[0].tokenId, id);
        assertEq(items[0].creator, alice);
        assertEq(items[0].claimedAt, block.timestamp);
        assertEq(items[0].tokenURI, bottle.tokenURI(id));
        vm.prank(bob);
        bottle.transferFrom(bob, carol, id);
        assertEq(bottle.balanceOf(bob), 0);
        assertEq(bottle.ownerOf(id), carol);
        (items, total, cursor) = ocean.ownedPage(carol, 0, 1);
        assertEq(total, 1);
        assertEq(items[0].creator, alice);
        assertEq(items[0].claimedAt, block.timestamp);
    }

    function testCannotClaimOwnOrAgain() public {
        uint256 id = mint(alice, "ipfs://demo");
        vm.prank(alice);
        vm.expectRevert(OceanV2.OwnBottle.selector);
        ocean.claim(id);
        assertEq(bottle.ownerOf(id), address(ocean));
        vm.prank(bob);
        ocean.claim(id);
        vm.prank(carol);
        vm.expectRevert(OceanV2.NotDrifting.selector);
        ocean.claim(id);
        assertEq(bottle.ownerOf(id), bob);
    }

    function testOnlyOceanMayIssueOrTransferOceanToken() public {
        uint256 id = mint(alice, "ipfs://demo");
        vm.prank(bob);
        vm.expectRevert(BottleV2.OnlyOcean.selector);
        bottle.mintToOcean("ipfs://unauthorized");
        vm.prank(bob);
        vm.expectRevert(BottleV2.OnlyOcean.selector);
        bottle.transferFromOcean(id, bob);
        vm.prank(bob);
        vm.expectRevert();
        bottle.transferFrom(address(ocean), bob, id);
        assertEq(bottle.nextTokenId(), 1);
        assertEq(bottle.ownerOf(id), address(ocean));
    }

    function testCannotReturnClaimedBottleToOcean() public {
        uint256 id = mint(alice, "ipfs://demo");
        vm.prank(bob);
        ocean.claim(id);
        vm.prank(bob);
        vm.expectRevert(BottleV2.ReturnToOcean.selector);
        bottle.transferFrom(bob, address(ocean), id);
        assertEq(bottle.ownerOf(id), bob);
        assertEq(ocean.eligibleDriftingCount(carol), 0);
    }

    function testReceiverCallbackCannotClaimAgain() public {
        uint256 id = mint(alice, "ipfs://demo");
        ClaimReceiver receiver = new ClaimReceiver(ocean);
        receiver.take(id);
        assertTrue(receiver.secondClaimRejected());
        assertEq(bottle.ownerOf(id), address(receiver));
        assertEq(ocean.driftingByCreator(alice), 0);
    }

    function testPagesAndRandomIndicesBeyond255() public {
        for (uint256 i; i < 260; ++i) {
            mint(i % 2 == 0 ? alice : bob, "ipfs://demo");
        }
        assertEq(ocean.eligibleDriftingCount(alice), 130);
        assertEq(ocean.eligibleDriftingCount(bob), 130);
        assertEq(ocean.eligibleDriftingCount(carol), 260);
        (OceanV2.BottleInfo[] memory items, uint256 total, uint256 cursor) = ocean.ownedPage(address(ocean), 250, 50);
        assertEq(total, 260);
        assertEq(cursor, 260);
        assertEq(items.length, 10);
        assertEq(items[6].tokenId, 256);
        assertEq(items[6].creator, alice);
        uint256[] memory indices = new uint256[](3);
        indices[0] = 258; indices[1] = 1; indices[2] = 256;
        items = ocean.ownedAtIndices(address(ocean), indices);
        assertEq(items[0].tokenId, 258);
        assertEq(items[1].tokenId, 1);
        assertEq(items[2].tokenId, 256);
        vm.prank(carol);
        ocean.claim(256);
        assertEq(ocean.eligibleDriftingCount(alice), 130);
        assertEq(ocean.eligibleDriftingCount(bob), 129);
        (items,total,cursor) = ocean.ownedPage(carol, 0, 50);
        assertEq(total, 1);
        assertEq(items[0].tokenId, 256);
    }

    function testEmptyBoundsAndNoContractFee() public {
        (OceanV2.BottleInfo[] memory items, uint256 total, uint256 cursor) = ocean.ownedPage(alice, 999, 50);
        assertEq(items.length, 0);
        assertEq(total, 0);
        assertEq(cursor, 0);
        vm.expectRevert(OceanV2.InvalidPageSize.selector);
        ocean.ownedPage(alice, 0, 51);
        vm.expectRevert(OceanV2.InvalidPageSize.selector);
        ocean.ownedPage(alice, 0, 0);
        vm.expectRevert(OceanV2.EmptyURI.selector);
        ocean.mintAndAssign("");
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        (bool success,) = address(ocean).call{value: 1}(abi.encodeCall(ocean.mintAndAssign, ("ipfs://demo")));
        assertFalse(success);
        assertEq(address(ocean).balance, 0);
    }
}

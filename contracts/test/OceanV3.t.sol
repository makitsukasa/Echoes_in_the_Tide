// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {OceanV3} from "../src/OceanV3.sol";
import {BottleV2} from "../src/BottleV2.sol";

contract OceanV3Test is Test {
    OceanV3 private ocean;
    BottleV2 private bottle;
    address private alice = makeAddr("alice");
    address private bob = makeAddr("bob");

    function setUp() public {
        ocean = new OceanV3();
        bottle = ocean.bottle();
        vm.warp(1_800_000_000);
    }

    function testGeneratedPreviewEqualsCollectedMetadataAndOwnership() public {
        assertEq(ocean.version(), 3);
        assertEq(ocean.eligibleDriftingCount(alice), 0);
        string memory preview = ocean.generatedURI(7);
        vm.prank(alice);
        ocean.claimGenerated(7);
        assertEq(bottle.ownerOf(0), alice);
        assertEq(bottle.tokenURI(0), preview);
        assertEq(ocean.creatorOf(0), address(0));
        assertEq(ocean.claimedAt(0), block.timestamp);
        assertEq(ocean.eligibleDriftingCount(bob), 0);
        (OceanV3.BottleInfo[] memory items, uint256 total,) = ocean.ownedPage(alice, 0, 50);
        assertEq(total, 1);
        assertEq(items[0].creator, address(0));
        assertEq(items[0].tokenURI, preview);
        vm.prank(alice);
        bottle.transferFrom(alice, bob, 0);
        assertEq(bottle.ownerOf(0), bob);
        assertEq(ocean.creatorOf(0), address(0));
        vm.expectRevert(OceanV3.NotDrifting.selector);
        ocean.claim(0);
    }

    function testRealBottlesTakePriorityAndOwnBottleDoesNotBlockGenerated() public {
        vm.prank(alice);
        ocean.mintAndAssign("human message");
        assertEq(ocean.creatorOf(0), alice);
        vm.prank(bob);
        vm.expectRevert(OceanV3.RealBottleAvailable.selector);
        ocean.claimGenerated(0);
        assertEq(bottle.nextTokenId(), 1);
        vm.prank(alice);
        ocean.claimGenerated(5);
        assertEq(bottle.ownerOf(1), alice);
        assertEq(ocean.eligibleDriftingCount(bob), 1);
        vm.prank(bob);
        ocean.claim(0);
        assertEq(bottle.ownerOf(0), bob);
        assertEq(ocean.eligibleDriftingCount(bob), 0);
        vm.prank(bob);
        ocean.claimGenerated(511);
        assertEq(bottle.ownerOf(2), bob);
    }

    function testEverySeedUniqueAndInvalidSeedReverts() public {
        bytes32[] memory hashes = new bytes32[](512);
        for (uint256 i; i < 512; ++i) {
            hashes[i] = keccak256(bytes(ocean.generatedMessage(i)));
            for (uint256 j; j < i; ++j) assertTrue(hashes[j] != hashes[i]);
        }
        vm.expectRevert(OceanV3.InvalidSeed.selector);
        ocean.generatedURI(512);
        vm.expectRevert(OceanV3.InvalidSeed.selector);
        ocean.claimGenerated(512);
        assertEq(bottle.nextTokenId(), 0);
    }
}
